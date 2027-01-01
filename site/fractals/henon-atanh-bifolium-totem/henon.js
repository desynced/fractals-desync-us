/* Henon-Atanh Bifolium Totem - WebGL2 viewer module for fractals.desync.us.
 * Rewritten from scratch (Dec 2026) as a genuine full-plane continuous fractal:
 *   Henon domain warp  ->  iteration z = gain*atanh(beta*z) - z^2 + c  ->  polar bifolium orbit trap.
 * No hard-cut regions, no pixel stipple. Same viewer architecture as entry 01 (scoped DOM,
 * AbortController listeners, unmount frees the GL context). MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=80";
import { createHashState } from "../hash-state.js?v=80";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, createAccum, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportTiledPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT, halton2,
} from "../engine.js?v=80";

export const VIEW_PRESETS = [
  { name: "Full Totem", center: [-0.45, 0.0], zoom: 1.0 },
  { name: "Heart Core", center: [-0.45, 0.0], zoom: 2.2 },
  { name: "Left Rosette", center: [-1.55, 0.0], zoom: 2.6 },
  { name: "Lyapunov Warp", center: [-0.45, 0.0], zoom: 1.05, viz: 1, warp: 0.58 },
];
export const DEFAULTS = Object.freeze({
  view: 0, zoom: 1.0, panX: 0, panY: 0,
  anim: true, speed: 1.0,
  morph: 0.0, warp: 0.0, gain: 1.0, trap: 1.0, sym: 0,
  pal: 0, palShift: 0.0, ss: 0, viz: 0, cuts: true,
});

export function mount(host, opts = {}) {

  const MARKUP = `<canvas class="gl" aria-label="Henon-Atanh Bifolium Totem fractal. Drag to pan, scroll to zoom."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">henon-atanh-bifolium-totem</span></div>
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

  // ---------------------------------------------------------------- GLSL ----
  const VERT = "#version 300 es\n" +
    "void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";

  const FRAG = `#version 300 es
precision highp float;
uniform vec2 uSymC;
out vec4 fragColor;
uniform vec2 uResolution;
uniform float uZoom; uniform vec2 uCenter; uniform vec2 uCenterOffsetPx;
uniform float uMorph; uniform float uHenonWarp; uniform float uAtanhGain; uniform float uTrap;
uniform int uSym; uniform float uBeta; uniform float uScale; uniform int uIter;
uniform float uHA; uniform float uHB; uniform float uTime; uniform float uTrapScale; uniform int uJulia;
uniform vec2 uSeedOff; uniform int uPal; uniform float uPalShift; uniform float uFreq; uniform float uSharp; uniform int uSS;
uniform int uViz; uniform int uCuts; uniform int uMode; uniform int uHeat;
uniform vec2 uJitter; uniform vec2 uTileOrigin; uniform vec2 uFullRes;
int gSteps;
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y, a.x*b.y+a.y*b.x); }
vec2 cdiv(vec2 a, vec2 b){ return vec2(a.x*b.x+a.y*b.y, a.y*b.x-a.x*b.y)/max(dot(b,b),1e-12); }
vec2 clog(vec2 z){
  // Both signs of zero on the positive real axis have argument zero.
  float angle = (z.y == 0.0 && z.x >= 0.0) ? 0.0 : atan(z.y, z.x);
  return vec2(0.5*log(max(dot(z,z),1e-20)), angle);
}
vec2 catanh(vec2 z){ return 0.5*clog(cdiv(vec2(1.0+z.x, z.y), vec2(1.0-z.x, -z.y))); }
vec2 safeAtanhIn(vec2 w){
  const float eps = 0.03;
  vec2 a = vec2(1.0,0.0);
  float d1 = length(w - a); float d2 = length(w + a);
  // At a pole the radial direction is undefined. Choose the inner real side.
  if (d1 < eps) return d1 > 0.0 ? a + (w - a) * (eps / d1) : a * (1.0 - eps);
  if (d2 < eps) return d2 > 0.0 ? -a + (w + a) * (eps / d2) : -a * (1.0 - eps);
  return w;
}
vec3 palN(float t, vec3 c0, vec3 c1, vec3 c2, vec3 c3){
  float u = fract(t) * 4.0; float f = 0.5 - 0.5*cos(3.14159265*fract(u)); int s = int(floor(u));
  if (s == 0) return mix(c0,c1,f); if (s == 1) return mix(c1,c2,f); if (s == 2) return mix(c2,c3,f); return mix(c3,c0,f);
}
vec3 pal(float t){
  t += uPalShift;
  if (uPal == 1) return palN(t, vec3(0.0,0.03,0.0), vec3(0.9,1.0,0.92), vec3(0.0,1.0,0.35), vec3(0.0,0.45,0.4));
  if (uPal == 2) return palN(t, vec3(0.02,0.015,0.01), vec3(1.0,0.95,0.8), vec3(1.0,0.72,0.25), vec3(0.35,0.2,0.05));
  if (uPal == 3) return palN(t, vec3(0.0,0.02,0.12), vec3(0.85,0.97,1.0), vec3(0.2,0.8,1.0), vec3(0.45,0.1,0.85));
  if (uPal == 4) return palN(t, vec3(0.05,0.0,0.12), vec3(0.95,0.9,1.0), vec3(0.75,0.3,1.0), vec3(0.2,0.0,0.45));
  return palN(t, vec3(0.0,0.0,0.52), vec3(1.0,1.0,0.96), vec3(1.0,0.71,0.0), vec3(0.61,0.0,0.0));
}
vec2 catanhDeriv(vec2 w){
  vec2 w2 = cmul(w, w);
  vec2 den = vec2(1.0 - w2.x, -w2.y);
  return cdiv(vec2(1.0, 0.0), den);
}
// returns vec4(logTrap, smoothEsc, escaped, acc)
vec4 orbit(vec2 q){
  float m = uMorph;
  vec2 seed = vec2(-0.15 + 0.55*cos(m), 0.42*sin(m)) + uSeedOff;
  seed += 0.03 * vec2(cos(uTime*0.45), sin(uTime*0.45));
  vec2 c, z;
  if (uJulia == 1) { z = q * uScale; c = seed; } else { z = vec2(0.0); c = q * uScale + seed; }
  float minB = 1e5, acc = 0.0;
  float esc = -1.0; float r2 = 0.0;
  float lyap = 0.0;
  float jac = 1.0;
  int maxIt = uIter > 0 ? uIter : 72;
  gSteps = 0;
  for (int i = 0; i < 200; i++){
    if (i >= maxIt) break;
    gSteps = i + 1;
    vec2 w = z * uBeta;
    vec2 wSafe = safeAtanhIn(w);
    vec2 dz = uAtanhGain * catanhDeriv(wSafe) * uBeta - 2.0 * z;
    jac *= max(length(dz), 1e-6);
    lyap += log(max(length(dz), 1e-6));
    z = uAtanhGain * catanh(wSafe) - cmul(z,z) + c;
    r2 = dot(z,z);
    float r = sqrt(r2);
    float th = r2 > 0.0 ? atan(z.y, z.x) : 0.0;
    float ct = cos(th);
    float bif = abs(r - uTrapScale*abs(sin(th))*ct*ct);
    minB = min(minB, bif);
    acc += exp(-6.0*bif);
    if (r2 > 256.0) { esc = float(i) + 1.0 - log2(max(0.5*log2(r2), 1e-4)); break; }
  }
  if (esc < 0.0) esc = float(maxIt);
  float ftle = lyap / max(float(gSteps), 1.0);
  if (uViz == 1) {
    return vec4(ftle, esc, r2 > 256.0 ? 1.0 : 0.0, jac);
  }
  return vec4(log(minB + 1e-5), esc, r2 > 256.0 ? 1.0 : 0.0, acc);
}
vec2 planeAt(vec2 frag){
  vec2 res = (uFullRes.x > 1.0) ? uFullRes : uResolution;
  float scl = res.y;
  float asp = res.x / res.y;
  if (asp < 1.0) scl = res.x * 0.80;
  vec2 p = (frag - 0.5*res - uCenterOffsetPx) / scl / max(uZoom, 0.01) + uCenter;
  if (uSym == 1) p.x = abs(p.x);
  else if (uSym == 2) {
    vec2 d = p - uSymC;
    float rr = length(d);
    float an = rr > 0.0 ? atan(d.y, d.x) : 0.0;
    float sec = 1.5707963;
    an = abs(mod(an + 0.7853982, sec) - 0.7853982);
    p = uSymC + rr * vec2(cos(an), sin(an));
    p.x = uSymC.x + abs(p.x - uSymC.x);
  }
  vec2 s = p * 1.1;
  vec2 h = vec2(1.0 - uHA*s.x*s.x + s.y, uHB*s.x);
  h = (h - vec2(0.6, 0.0)) / 1.1;
  return p + uHenonWarp * (h - p);
}
uniform float uRelief; uniform float uDark; uniform float uEscMix; uniform float uValFloor; uniform float uInt;
${GLSL_HEAT}
vec3 shade(vec2 frag){
  vec2 q = planeAt(frag);
  vec4 o = orbit(q);
  float lt = o.x;
  float esc = o.y;
  if (uHeat == 1 || uMode == 2) {
    return heatRamp(float(gSteps) / 72.0);
  }
  if (uViz == 1) {
    float t = clamp(0.5 + 0.35 * lt, 0.0, 1.0);
    vec3 ly = pal(t);
    if (o.z < 0.5) ly *= 0.35;
    if (uMode == 1) {
      float e = clamp(esc / 72.0, 0.0, 1.0);
      vec3 mathCol = mix(vec3(0.04, 0.08, 0.22), vec3(0.15, 0.95, 0.70), e);
      mathCol = mix(mathCol, vec3(1.00, 0.82, 0.20), smoothstep(0.55, 1.0, e));
      ly = mix(ly * 0.20, mathCol, 0.86);
    }
    return ly;
  }
  float lx = orbit(planeAt(frag + vec2(1.0, 0.0))).x;
  float ly = orbit(planeAt(frag + vec2(0.0, 1.0))).x;
  float gx = lx - lt, gy = ly - lt;
  float g = length(vec2(gx, gy));
  float tBoost = clamp(uTrap - 1.0, 0.0, 1.0);
  float ph = lt * uFreq * (1.0 + 1.4 * tBoost);
  float band = 0.5 + 0.5*cos(ph);
  float trapAmt = smoothstep(0.0, 1.0, clamp(uTrap, 0.0, 1.0));
  // colour index: trap phase plus escape depth
  float coord = ph / 6.2831853 + esc * uEscMix;
  vec3 base = pal(coord);
  float crest = pow(band, uSharp);
  float shadeL = mix(uValFloor * (1.0 - 0.75 * tBoost), 1.0, crest);
  vec3 col = base * shadeL;
  float fil = pow(band, 12.0);
  col += mix(vec3(1.0), base, 0.5) * fil * 0.35;
  // relief (mild, saturation-preserving)
  vec2 gd = vec2(gx, gy) / max(g, 1e-6);
  float slope = g / (g + 0.06);
  float diff = dot(gd, normalize(vec2(-0.55, 0.83)));
  col *= clamp(1.0 + uRelief * slope * diff * 0.45, 0.55, 1.45);
  float spec = pow(clamp(slope * (0.5 + 0.5*diff), 0.0, 1.0), 10.0);
  col += vec3(1.0, 0.98, 0.92) * spec * 0.25 * uRelief;
  // trap slider 0 -> smooth escape bands
  float eb = 0.5 + 0.5*cos(esc * 0.55);
  vec3 escCol = pal(esc * 0.045) * (0.25 + 0.75*pow(eb, 1.5));
  col = mix(escCol, col, trapAmt);
  // trap > 1 intensifies filament glow
  col += mix(vec3(1.0), base, 0.3) * fil * 0.5 * tBoost;
  if (uCuts == 1) {
    float cut = 1.0 / max(uBeta, 1e-4);
    float dx = min(abs(q.x - cut), abs(q.x + cut));
    float band = 1.0 - smoothstep(0.0, 0.018, dx);
    float slit = band * smoothstep(0.0, 0.04, abs(q.y));
    col = mix(col, vec3(1.0, 0.92, 0.35), slit * 0.85);
  }
  if (uMode == 1) {
    float e = clamp(esc / 72.0, 0.0, 1.0);
    vec3 mathCol = mix(vec3(0.04, 0.08, 0.22), vec3(0.15, 0.95, 0.70), e);
    mathCol = mix(mathCol, vec3(1.00, 0.82, 0.20), smoothstep(0.55, 1.0, e));
    col = mix(col * 0.20, mathCol, 0.86);
  }
  return col;
}
void main(){
  vec2 frag0 = gl_FragCoord.xy + uTileOrigin + uJitter;
  vec3 col = vec3(0.0);
  if (uSS == 1) col = shade(frag0);
  else {
    col += shade(frag0 + vec2(-0.25,-0.25));
    col += shade(frag0 + vec2( 0.25,-0.25));
    col += shade(frag0 + vec2(-0.25, 0.25));
    col += shade(frag0 + vec2( 0.25, 0.25));
    col *= 0.25;
  }
  col = pow(clamp(col, 0.0, 1.0), vec3(0.95));
  fragColor = vec4(col, 1.0);
}
`;

  // --------------------------------------------------------------- State ----
  const PALETTES = [
    { name: "Totem Fire" }, { name: "Phosphor" }, { name: "Obsidian Gold" }, { name: "Glacial Plasma" }, { name: "Ultraviolet" },
  ];
  let state = Object.assign({}, DEFAULTS);
  let simTime = 0;
  let uiVisible = true;

  const BASE_ZOOM = 0.36;
  const ZOOM_MIN = 0.2, ZOOM_MAX = 60.0, PAN_LIMIT = 6.0;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const $ = (id) => host.querySelector("#" + id);

  // ------------------------------------------------------------- WebGL ----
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
  ["uResolution","uTime","uZoom","uCenter","uCenterOffsetPx","uMorph","uHenonWarp","uAtanhGain","uTrap","uSym","uBeta","uScale","uIter",
   "uHA","uHB","uTrapScale","uJulia","uSeedOff","uPal","uPalShift","uFreq","uSharp","uSS","uRelief","uDark","uEscMix","uValFloor","uInt","uSymC",
   "uViz","uCuts","uMode","uHeat","uJitter","uTileOrigin","uFullRes"
  ].forEach((n) => { U[n] = program ? gl.getUniformLocation(program, n) : null; });

  const drs = createDrs({ isAuto: () => state.ss === 0, dragScale: 0.58 });
  bindSliderScale(drs, host, signal, () => { if (accum) accum.reset(); render(); });
  let gpuLoop = null;
  const inertia = createCameraInertia();
  let accum = null;
  try { accum = createAccum(gl); } catch (_) { accum = null; }
  let visMode = 0, heatOn = false, jitter = [0, 0];
  let tile = { x: 0, y: 0, fullW: 0, fullH: 0 };
  let chrome = null, interacting = false;
  let dpr = 1;
  function resize() {
    dpr = nativeDpr(state.ss === 1 ? 1 : state.ss === 4 ? 2 : 0, { highCap: 2.0, autoCap: 2.0 }) * drs.scale();
    applyCanvasSize(canvas, gl, dpr);
  }
  on(window, "resize", () => { resize(); if (accum) accum.reset(); render(); });

  function ssFactor() {
    if (state.ss === 1) return 1;
    if (state.ss === 4) return 4;
    return (window.innerWidth < 820 || (window.matchMedia && matchMedia("(pointer: coarse)").matches && window.innerWidth < 1100)) ? 1 : 4;
  }
  function viewCenter() {
    const c = VIEW_PRESETS[state.view].center;
    return [c[0] + state.panX, c[1] + state.panY];
  }
  function effZoom() { return BASE_ZOOM * VIEW_PRESETS[state.view].zoom * state.zoom; }
  function hudCenterOffsetPx() {
    // Desktop side HUD occludes part of the canvas. Shift the screen center onto
    // the unoccluded width so centered features stay balanced. Hidden HUD and
    // mobile drawer layouts keep a true canvas center.
    if (!uiVisible || window.innerWidth < 860) return [0, 0];
    const panelEl = $("panel");
    if (!panelEl || panelEl.hidden) return [0, 0];
    const pr = panelEl.getBoundingClientRect();
    const cr = canvas.getBoundingClientRect();
    if (pr.width >= cr.width * 0.72) return [0, 0];
    const occludedCss = Math.max(0, Math.min(cr.right, pr.right) - Math.max(cr.left, pr.left));
    if (occludedCss < 1) return [0, 0];
    const scale = canvas.width / Math.max(cr.width, 1);
    const panelMid = pr.left + pr.width * 0.5;
    const canvasMid = cr.left + cr.width * 0.5;
    const sign = panelMid > canvasMid ? -1 : 1;
    return [sign * 0.5 * occludedCss * scale, 0];
  }

  function drawOnce() {
    gl.useProgram(program);
    const c = viewCenter();
    const off = hudCenterOffsetPx();
    gl.uniform2f(U.uResolution, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, state.anim ? simTime : 0.0);
    gl.uniform1f(U.uZoom, effZoom());
    gl.uniform2f(U.uCenter, c[0], c[1]);
    gl.uniform2f(U.uCenterOffsetPx, off[0], off[1]);
    gl.uniform1f(U.uMorph, state.morph);
    gl.uniform1f(U.uHenonWarp, state.warp);
    gl.uniform1f(U.uAtanhGain, state.gain);
    gl.uniform1f(U.uTrap, state.trap);
    gl.uniform1i(U.uSym, state.sym | 0);
    gl.uniform1f(U.uBeta, 0.8);
    gl.uniform1f(U.uScale, 1.0);
    gl.uniform1i(U.uIter, 72);
    gl.uniform1f(U.uHA, 1.4);
    gl.uniform1f(U.uHB, 0.3);
    gl.uniform1f(U.uTrapScale, 0.9);
    gl.uniform1i(U.uJulia, 0);
    gl.uniform2f(U.uSeedOff, 0.0, 0.0);
    gl.uniform1i(U.uPal, state.pal | 0);
    gl.uniform1f(U.uPalShift, state.palShift);
    gl.uniform1f(U.uFreq, 4.5);
    gl.uniform1f(U.uSharp, 1.2);
    gl.uniform1i(U.uSS, ssFactor());
    gl.uniform1f(U.uRelief, 0.5);
    gl.uniform1f(U.uDark, 0.0);
    gl.uniform1f(U.uEscMix, 0.03);
    gl.uniform1f(U.uValFloor, 0.72);
    gl.uniform1f(U.uInt, 1.0);
    gl.uniform2f(U.uSymC, -0.45, 0.0);
    gl.uniform1i(U.uViz, state.viz | 0);
    gl.uniform1i(U.uCuts, state.cuts ? 1 : 0);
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

  // Animation loop: time advances only while playing and Speed > 0.
  let lastT = performance.now();
  const keysHeld = new Set();
  function frame(now) {
    const dtInertia = Math.min(Math.max((now - lastT) / 1000, 0), 0.1);
    const coast = inertia.tick(dtInertia);
    if (coast.moving) {
      panByPixels(coast.x * bufScale(), coast.y * bufScale());
      if (coast.z) zoomAt(state.zoom * Math.exp(coast.z), canvas.clientWidth * 0.5, canvas.clientHeight * 0.5);
      interacting = true; drs.markInteract(); if (accum) accum.reset();
      syncUI(); render();
    } else if (!pointers.size) { interacting = false; drs.markSettle(); }
    const dt = clamp((now - lastT) / 1000, 0, 0.1);
    lastT = now;
    let dirty = false, zoomKey = false;
    if (keysHeld.has("ArrowUp")) { state.zoom = clamp(state.zoom * Math.exp(0.90 * dt), ZOOM_MIN, ZOOM_MAX); dirty = true; zoomKey = true; }
    if (keysHeld.has("ArrowDown")) { state.zoom = clamp(state.zoom * Math.exp(-0.90 * dt), ZOOM_MIN, ZOOM_MAX); dirty = true; zoomKey = true; }
    if (state.anim && state.speed > 0) { simTime += dt * state.speed; dirty = true; interacting = true; drs.markInteract(); }
    drs.tick(now);
    if (!dirty && !interacting && accum && accum.needsMore() && drs.settled() && !heatOn && visMode === 0) render();
    else if (dirty) { if (zoomKey) syncUI(); render(); }
    if (!(state.anim && state.speed > 0) && !keysHeld.size) interacting = false;
  }

  // ---------------------------------------------------- Coordinate maths ----
  function planeScale() {
    const asp = canvas.width / canvas.height;
    return asp < 1.0 ? canvas.width * 0.80 : canvas.height;
  }
  function pixelToPlane(px, py) {
    const eff = Math.max(effZoom(), 0.001);
    const c = viewCenter();
    const s = planeScale();
    const off = hudCenterOffsetPx();
    return [
      (px - (0.5 * canvas.width + off[0])) / (s * eff) + c[0],
      (py - (0.5 * canvas.height + off[1])) / (s * eff) + c[1],
    ];
  }
  function clientToBuffer(cx, cy) {
    const r = canvas.getBoundingClientRect();
    return [(cx - r.left) * (canvas.width / r.width), (r.height - (cy - r.top)) * (canvas.height / r.height)];
  }
  function zoomAt(newZoom, cx, cy) {
    newZoom = clamp(newZoom, ZOOM_MIN, ZOOM_MAX);
    const pb = clientToBuffer(cx, cy);
    const before = pixelToPlane(pb[0], pb[1]);
    state.zoom = newZoom;
    const after = pixelToPlane(pb[0], pb[1]);
    state.panX = clamp(state.panX + before[0] - after[0], -PAN_LIMIT, PAN_LIMIT);
    state.panY = clamp(state.panY + before[1] - after[1], -PAN_LIMIT, PAN_LIMIT);
  }
  function panByPixels(dxBuf, dyBuf) {
    const k = Math.max(planeScale(), 1) * Math.max(effZoom(), 0.001);
    state.panX = clamp(state.panX - dxBuf / k, -PAN_LIMIT, PAN_LIMIT);
    state.panY = clamp(state.panY + dyBuf / k, -PAN_LIMIT, PAN_LIMIT);
  }

  // ------------------------------------------------------------- Pointer ----
  const pointers = new Map();
  let lastPinch = null;
  function bufScale() { const r = canvas.getBoundingClientRect(); return canvas.width / r.width; }
  function pinchInfo() {
    const pts = Array.from(pointers.values());
    const a = pts[0], b = pts[1];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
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
    const s = bufScale();
    if (pointers.size === 1) {
      panByPixels((cur.x - prev.x) * s, (cur.y - prev.y) * s);
    } else if (pointers.size === 2 && lastPinch) {
      const p = pinchInfo();
      panByPixels((p.mx - lastPinch.mx) * s, (p.my - lastPinch.my) * s);
      if (lastPinch.d > 0 && p.d > 0) zoomAt(state.zoom * (p.d / lastPinch.d), p.mx, p.my);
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
    const factor = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016));
    zoomAt(state.zoom * factor, e.clientX, e.clientY);
    syncUI(); render();
  }, { passive: false, signal });
  on(canvas, "dblclick", () => {
    resetView(); syncUI(); render(); toast("View reset");
  });

  bindStandardHotkeys({
    signal,
    onSpace: () => { state.anim = !state.anim; syncUI(); render(); },
    onR: () => { resetView(); syncUI(); render(); toast("View reset"); },
    onH: () => { setUIVisible(!uiVisible); },
    onF: () => { toggleFullscreen(host); },
    onM: () => { if (chrome) chrome.cycleMode(); },
    onD: () => { if (chrome) chrome.toggleHeat(); },
    onC: () => { hashState.copyLink($("linkBtn")); },
    onS: () => { savePNG(); },
    onExtra: (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); keysHeld.add(e.key); interacting = true; drs.markInteract(); return; }
      const k = e.key.toLowerCase();
      if (k === "v") { setView((state.view + 1) % VIEW_PRESETS.length); syncUI(); render(); }
    },
  });
  on(window, "keyup", (e) => { keysHeld.delete(e.key); });
  on(window, "blur", () => keysHeld.clear());

  // -------------------------------------------------------------- Actions ---
  function setView(v) {
    state.view = v;
    state.panX = 0;
    state.panY = 0;
    state.zoom = 1.0;
    const p = VIEW_PRESETS[v] || VIEW_PRESETS[0];
    state.viz = (p.viz != null) ? p.viz : DEFAULTS.viz;
    state.warp = (p.warp != null) ? p.warp : DEFAULTS.warp;
  }
  function resetView() { state.view = 0; state.panX = 0; state.panY = 0; state.zoom = 1.0; }
  function resetAll() {
    Object.assign(state, DEFAULTS);
    simTime = 0;
    try { history.replaceState(history.state, "", location.href.split("#")[0]); } catch (_) {}
  }
  function setUIVisible(v) {
    uiVisible = v;
    host.classList.toggle("ui-hidden", !v);
    updateShowBtn();
    render();
  }

  let toastTimer = null;
  function toast(msg) {
    const el = host.querySelector(".toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
  }

  async function savePNG() {
    toast("Exporting tiled PNG");
    try {
      const info = await exportTiledPNG({
        canvas, gl, slug: "henon-atanh-bifolium-totem", filename: stampName("henon-atanh-bifolium-totem"),
        renderTile: (t) => {
          tile = { x: t.tileX, y: t.tileY, fullW: t.fullW, fullH: t.fullH };
          render({ tile: true });
        },
        restore: () => { tile = { x: 0, y: 0, fullW: 0, fullH: 0 }; resize(); render(); },
      });
      toast("Saved PNG (" + info.width + "x" + info.height + ")");
    } catch (_) { toast("PNG export failed"); }
  }

  // ----------------------------------------------------------- URL hash -----
  // Shared helper: compact, defaults omitted, debounced replaceState, hashchange.
  const hashState = createHashState({
    defaults: DEFAULTS,
    getState: () => state,
    delay: 200,
    fields: [
      { key: "view", hash: "v", type: "int", min: 0, max: VIEW_PRESETS.length - 1 },
      { key: "zoom", hash: "z", digits: 4, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "panX", hash: "px", digits: 4, min: -PAN_LIMIT, max: PAN_LIMIT },
      { key: "panY", hash: "py", digits: 4, min: -PAN_LIMIT, max: PAN_LIMIT },
      { key: "morph", hash: "m", digits: 3, min: 0, max: 6.2832 },
      { key: "warp", hash: "w", digits: 3, min: 0, max: 1.4, fallback: (s) => (VIEW_PRESETS[s.view] || VIEW_PRESETS[0]).warp },
      { key: "gain", hash: "g", digits: 3, min: 0.4, max: 1.8 },
      { key: "trap", hash: "t", digits: 3, min: 0, max: 2 },
      { key: "sym", hash: "sy", type: "int", min: 0, max: 2 },
      { key: "pal", hash: "pl", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "palShift", hash: "ps", digits: 3, min: 0, max: 1 },
      { key: "ss", hash: "q", type: "int", min: 0, max: 4 },
      { key: "viz", hash: "vz", type: "int", min: 0, max: 1, fallback: (s) => (VIEW_PRESETS[s.view] || VIEW_PRESETS[0]).viz },
      { key: "cuts", hash: "cu", type: "bool" },
      { key: "speed", hash: "sp", digits: 2, min: 0, max: 2.5 },
      { key: "anim", hash: "a", type: "bool" },
    ],
    afterDecode: (map) => {
      state.view = clamp(state.view | 0, 0, VIEW_PRESETS.length - 1);
      state.ss = state.ss === 1 ? 1 : state.ss === 4 ? 4 : 0;
      const p = VIEW_PRESETS[state.view] || VIEW_PRESETS[0];
      if (!("vz" in map) && p.viz != null) state.viz = p.viz;
      if (!("w" in map) && p.warp != null) state.warp = p.warp;
    },
  });
  state = hashState.watch(state);
  function encodeHash() { return hashState.encode(); }
  function decodeHash() { return hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
    syncUI();
    render();
  }, signal);

  // ------------------------------------------------------------ UI bind -----
  const panel = $("panel");
  function setPressed(container, attr, value) {
    container.querySelectorAll("button").forEach((b) => {
      const pressed = b.dataset[attr] === String(value);
      b.setAttribute("aria-pressed", String(pressed));
      b.classList.toggle("active", pressed);
    });
  }
  function paintRange(el) {
    const min = +el.min, max = +el.max;
    el.style.setProperty("--pct", (((+el.value - min) / (max - min)) * 100).toFixed(2) + "%");
  }
  const ranges = {
    zoom:     { fmt: (v) => v.toFixed(2) + "x" },
    speed:    { fmt: (v) => v.toFixed(2) + "x" },
    morph:    { fmt: (v) => v.toFixed(2) },
    warp:     { fmt: (v) => v.toFixed(2) },
    gain:     { fmt: (v) => v.toFixed(2) },
    trap:     { fmt: (v) => v.toFixed(2) },
    palShift: { fmt: (v) => v.toFixed(2) },
  };
  const zoomToSlider = (z) => Math.log(z / ZOOM_MIN) / Math.log(ZOOM_MAX / ZOOM_MIN);
  const sliderToZoom = (s) => ZOOM_MIN * Math.pow(ZOOM_MAX / ZOOM_MIN, s);

  function syncUI() {
    host.querySelectorAll("[data-range]").forEach((el) => {
      const key = el.dataset.range;
      el.value = key === "zoom" ? zoomToSlider(state.zoom) : state[key];
      paintRange(el);
      const out = host.querySelector('[data-val="' + key + '"]');
      if (out) out.textContent = ranges[key].fmt(key === "zoom" ? state.zoom : +state[key]);
    });
    setPressed($("viewSeg"), "view", state.view);
    setPressed($("ssSeg"), "ss", state.ss);
    setPressed($("symSeg"), "sym", state.sym);
    setPressed($("vizSeg"), "viz", state.viz);
    const cutsEl = $("cuts");
    if (cutsEl) cutsEl.checked = !!state.cuts;
    setPressed($("palPresets"), "pal", state.pal);
    const pb = $("playBtn");
    pb.textContent = state.anim ? "|| Pause" : "> Play";
    pb.setAttribute("aria-pressed", String(state.anim));
  }

  function bindUI() {
    host.querySelectorAll("[data-range]").forEach((el) => {
      on(el, "input", () => {
        const key = el.dataset.range;
        state[key] = key === "zoom" ? sliderToZoom(+el.value) : (+el.value);
        syncUI(); render();
      });
    });
    $("viewSeg").querySelectorAll("button").forEach((b) => on(b, "click", () => { setView(+b.dataset.view); syncUI(); render(); }));
    $("ssSeg").querySelectorAll("button").forEach((b) => on(b, "click", () => { state.ss = +b.dataset.ss; syncUI(); render(); }));
    $("symSeg").querySelectorAll("button").forEach((b) => on(b, "click", () => { state.sym = +b.dataset.sym; syncUI(); render(); }));
    if ($("vizSeg")) $("vizSeg").querySelectorAll("button").forEach((b) => on(b, "click", () => { state.viz = +b.dataset.viz; syncUI(); render(); }));
    if ($("cuts")) on($("cuts"), "change", () => { state.cuts = !!$("cuts").checked; syncUI(); render(); });

    const pp = $("palPresets");
    PALETTES.forEach((p, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.dataset.pal = String(i);
      b.textContent = p.name;
      on(b, "click", () => { state.pal = i; syncUI(); render(); });
      pp.appendChild(b);
    });

    on($("playBtn"), "click", () => { state.anim = !state.anim; syncUI(); render(); });
    on($("resetViewBtn"), "click", () => { resetView(); syncUI(); render(); });
    on($("resetAllBtn"), "click", () => { resetAll(); syncUI(); render(); toast("Reset to default"); });
    on($("saveBtn"), "click", savePNG);
    hashState.bindCopy($("linkBtn"), signal);
    on($("collapseBtn"), "click", () => {
      setCollapsed(!panel.classList.contains("collapsed"));
    });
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

  injectModePanel(host);
  updateHint(host);
  chrome = mountChrome(host, {
    signal,
    onMode: (m) => { visMode = m; if (accum) accum.reset(); render(); },
    onHeat: (v) => { heatOn = v; if (accum) accum.reset(); render(); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => "02 HENON  " + (["ART","MATH","DEBUG"][visMode]) +
      ((heatOn || visMode === 2) ? "  HEAT" : "") +
      "  viz " + (state.viz ? "lyapunov" : "trap") +
      "  cuts " + (!state.cuts ? "off" : (heatOn || visMode === 2) ? "hidden(heat)" : state.viz ? "hidden(lyap)" : "on") +
      "  beta 0.80  endpoints +/-1.25  drs " + drs.scale().toFixed(2),
  });

  // Test / debug hook
  window.henon = {
    state: state,
    render: render,
    simTime: () => simTime,
    snapshot: () => { render(); return canvas.toDataURL("image/png"); },
    glError: () => gl.getError(),
    hudOffset: () => hudCenterOffsetPx(),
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
      if (window.henon && window.henon.state === state) delete window.henon;
    },
  };
}
