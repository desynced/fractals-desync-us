/* Shared viewer engine for fractals.desync.us.
 * DRS, Halton settle accumulation helpers, ART/MATH/DEBUG chrome, standardized
 * hotkeys, tiled PNG export, mobile [H] drawer, projector mode, guided tours,
 * and a 5-second 30fps loop recorder. Plain ASCII. MIT, (c) 2026 Joseph Ball.
 */

import { bindVisModeHash, getActiveHashState, scheduleActiveHash } from "./hash-state.js?v=78";
import { mountAcademicChrome, applyEmbedMode } from "./viewer-chrome.js?v=78";
import { mountA11yChrome, prefersReducedMotion, announce, applyReducedMotionDefaults } from "./a11y.js?v=78";
import { mountViewerTools, togglePerfHud, viewerToolsHotkeys } from "./viewer-tools.js?v=78";
import { GLSL_SAFEGUARDED_BISECT, GLSL_DOUBLE_FLOAT, kahanSum, createKahanAccumulator, safeguardedBisect, assessParameterReliability } from "./numerical.js?v=78";

export const ASSET_V = "78";
export { prefersReducedMotion };
export const MODE_ART = 0;
export const MODE_MATH = 1;
export const MODE_DEBUG = 2;
export const MODE_NAMES = ["ART", "MATH", "DEBUG"];

export function clamp(v, a, b) {
  return Math.min(b, Math.max(a, v));
}

export function isFormField(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const t = (el.type || "").toLowerCase();
    return t !== "range" && t !== "checkbox" && t !== "button" && t !== "submit";
  }
  if (el.isContentEditable) return true;
  return false;
}

export function isMobileViewport() {
  return window.innerWidth < 820 ||
    (window.matchMedia && matchMedia("(pointer: coarse)").matches && window.innerWidth < 1100);
}

export function nativeDpr(qual, opts) {
  const dev = window.devicePixelRatio || 1;
  const mobile = isMobileViewport();
  if (qual === 1) return 1.0;
  if (qual === 2) return Math.min(dev, (opts && opts.highCap) || 2.0);
  return mobile ? 1.0 : Math.min(dev, (opts && opts.autoCap) || 1.5);
}

export function halton(index, base) {
  let f = 1.0;
  let r = 0.0;
  let i = index | 0;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

export function halton2(index) {
  return [halton(index, 2) - 0.5, halton(index, 3) - 0.5];
}

let fullResHolds = 0;

export function holdFullResolution() {
  fullResHolds += 1;
}

export function releaseFullResolution() {
  fullResHolds = Math.max(0, fullResHolds - 1);
}

export function wantsFullResolution() {
  if (fullResHolds > 0) return true;
  if (recState) return true;
  try {
    if (typeof document !== "undefined" && document.documentElement &&
        document.documentElement.dataset && document.documentElement.dataset.fullRes === "1") {
      return true;
    }
  } catch (_) {}
  return false;
}

export function isTourMorphing() {
  try {
    const tour = typeof window !== "undefined" ? window.fractalsTour : null;
    return !!(tour && typeof tour.morphing === "function" && tour.morphing());
  } catch (_) {
    return false;
  }
}

export function isRecordingLoop() {
  return !!recState;
}

/* Adaptive DRS: under Auto, drop resolution while dragging, orbiting, wheel-
 * zooming, or scrubbing sliders, then snap back to native DPR when idle. */
export function createDrs(opts) {
  const dragScale = (opts && opts.dragScale) || 0.58;
  let interacting = false;
  let settleAt = 0;
  const settleMs = (opts && opts.settleMs) || 160;

  function isAuto() {
    return !opts || !opts.isAuto || !!opts.isAuto();
  }

  function markInteract() {
    if (!isAuto()) return;
    interacting = true;
    settleAt = 0;
  }

  function markSettle() {
    interacting = false;
    settleAt = (typeof performance !== "undefined" ? performance.now() : Date.now()) + settleMs;
  }

  function tick(now) {
    if (!interacting && settleAt && now >= settleAt) settleAt = 0;
  }

  function scale() {
    if (wantsFullResolution()) return 1;
    if (!isAuto()) return 1;
    return interacting ? dragScale : 1;
  }

  function settled() {
    return !interacting && !settleAt;
  }

  return { markInteract, markSettle, tick, scale, settled, isInteracting: () => interacting };
}

export function bindSliderScale(drs, host, signal, onSettle) {
  if (!drs || !host) return;
  let timer = 0;
  const settleMs = 160;
  const onInput = (e) => {
    const el = e && e.target;
    if (!el || el.tagName !== "INPUT") return;
    const t = (el.type || "").toLowerCase();
    if (t !== "range" && t !== "color") return;
    drs.markInteract();
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = 0;
      drs.markSettle();
      if (onSettle) onSettle();
    }, settleMs);
  };
  host.addEventListener("input", onInput, signal ? { signal } : undefined);
  if (signal) {
    signal.addEventListener("abort", () => {
      if (timer) { clearTimeout(timer); timer = 0; }
    });
  }
}

export function gpuIdleReady(opts) {
  if (isRecordingLoop() || isTourMorphing() || wantsFullResolution()) return false;
  if (opts && opts.animating) return false;
  if (opts && opts.interacting) return false;
  if (opts && opts.inertia && typeof opts.inertia.moving === "function" && opts.inertia.moving()) return false;
  if (opts && opts.drs && typeof opts.drs.settled === "function" && !opts.drs.settled()) return false;
  if (opts && opts.needsMore) return false;
  if (typeof window !== "undefined" && window.fractalsInertia && window.fractalsInertia.moving && window.fractalsInertia.moving()) return false;
  return true;
}

/* Subtle orbit / pan / zoom inertia. Viewers feed deltas while dragging and
 * keep coasting after release until velocity decays. Reduced motion skips coast. */
export function createCameraInertia(opts) {
  const damp = (opts && opts.damp != null) ? opts.damp : 7.4;
  const eps = (opts && opts.eps != null) ? opts.eps : 0.012;
  let vx = 0, vy = 0, vz = 0;
  let dragging = false;

  function reduced() {
    return prefersReducedMotion();
  }

  let lastNote = 0;

  function resolveSampleDt(sampleDt) {
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    let step = Number(sampleDt);
    if (!(step > 0) && lastNote) step = (now - lastNote) / 1000;
    lastNote = now;
    if (!(step > 0) || step > 0.1) step = 1 / 60;
    return step;
  }

  function noteOrbit(dx, dy, sampleDt) {
    if (reduced()) return;
    const step = resolveSampleDt(sampleDt);
    vx = dx / step;
    vy = dy / step;
    dragging = true;
  }

  function noteZoom(delta, sampleDt) {
    if (reduced()) return;
    const step = resolveSampleDt(sampleDt);
    vz = delta / step;
  }

  function release() {
    dragging = false;
  }

  function stop() {
    vx = vy = vz = 0;
    dragging = false;
  }

  function tick(dt) {
    if (reduced()) {
      stop();
      return { x: 0, y: 0, z: 0, moving: false };
    }
    if (dragging) return { x: 0, y: 0, z: 0, moving: false };
    const step = Math.min(Math.max(Number(dt) || 0, 0), 0.1);
    const k = damp;
    let decay;
    let integ;
    if (k === 0) {
      decay = 1;
      integ = step;
    } else {
      decay = Math.exp(-k * step);
      integ = (1 - decay) / k;
    }
    const x = vx * integ;
    const y = vy * integ;
    const z = vz * integ;
    vx *= decay;
    vy *= decay;
    vz *= decay;
    if (Math.abs(vx) < eps) vx = 0;
    if (Math.abs(vy) < eps) vy = 0;
    if (Math.abs(vz) < eps) vz = 0;
    return { x: x, y: y, z: z, moving: vx !== 0 || vy !== 0 || vz !== 0 || x !== 0 || y !== 0 || z !== 0 };
  }

  function moving() {
    return !reduced() && !dragging && (vx !== 0 || vy !== 0 || vz !== 0);
  }

  const api = { noteOrbit, noteZoom, release, stop, tick, moving };
  try { window.fractalsInertia = api; } catch (_) {}
  return api;
}

export function bindCanvasInertia(canvas, inertia, signal) {
  if (!canvas || !inertia) return;
  let last = null;
  const opt = signal ? { signal } : undefined;
  canvas.addEventListener("pointerdown", (e) => {
    last = { x: e.clientX, y: e.clientY, t: (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now() };
    inertia.stop();
  }, opt);
  canvas.addEventListener("pointermove", (e) => {
    if (!last) return;
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const sample = last.t ? (now - last.t) / 1000 : 1 / 60;
    inertia.noteOrbit(e.clientX - last.x, e.clientY - last.y, sample);
    last = { x: e.clientX, y: e.clientY, t: now };
  }, opt);
  const end = () => { last = null; inertia.release(); };
  canvas.addEventListener("pointerup", end, opt);
  canvas.addEventListener("pointercancel", end, opt);
  canvas.addEventListener("wheel", (e) => {
    inertia.noteZoom(-e.deltaY * 0.0012);
  }, signal ? { signal, passive: true } : { passive: true });
}

export function createGpuLoop(opts) {
  let rafId = 0;
  let running = false;
  const frame = opts.frame;
  const alive = opts.alive;
  const shouldHalt = opts.shouldHalt;

  function isGlContextLost() {
    if (typeof document === "undefined") return false;
    const stageEl = document.getElementById("stage");
    return Boolean(stageEl && stageEl.dataset && stageEl.dataset.glLost === "1");
  }

  function tick(now) {
    rafId = 0;
    if (!alive() || isGlContextLost()) { running = false; return; }
    try {
      frame(now);
    } catch (err) {
      running = false;
      throw err;
    }
    if (!alive() || isGlContextLost()) { running = false; return; }
    if (shouldHalt && shouldHalt()) { running = false; return; }
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (running || !alive() || isGlContextLost()) return;
    running = true;
    rafId = requestAnimationFrame(tick);
  }

  function wake() { start(); }

  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  return { start, wake, stop, id: () => rafId, running: () => running };
}

export function bindGpuWake(loop, host, signal) {
  if (!loop || !host) return;
  const wake = () => loop.wake();
  const opt = signal ? { signal } : undefined;
  const hostTypes = [
    "pointerdown", "pointerup", "pointercancel",
    "wheel", "keydown", "keyup", "input", "change", "click",
  ];
  for (let i = 0; i < hostTypes.length; i++) {
    host.addEventListener(hostTypes[i], wake, opt);
  }
  const canvas = host.querySelector("canvas");
  if (canvas) {
    canvas.addEventListener("pointerdown", wake, opt);
    canvas.addEventListener("wheel", wake, opt);
    canvas.addEventListener("pointermove", (e) => {
      if (e.buttons) wake();
    }, opt);
  }
  window.addEventListener("keydown", wake, opt);
  window.addEventListener("keyup", wake, opt);
  window.addEventListener("resize", wake, opt);
  window.addEventListener("hashchange", wake, opt);
  window.addEventListener("fractals-live-apply", wake, opt);
  document.addEventListener("visibilitychange", wake, opt);
}

let gpuDrawCount = 0;
let gpuDrawWindowStart = 0;
let gpuDrawWindowCount = 0;
let gpuDrawsPerSec = 0;
let lastGpuDrawAt = -Infinity;

function gpuNow(now) {
  if (now != null && Number.isFinite(now)) return now;
  return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
}

export function resetGpuDrawStats() {
  gpuDrawCount = 0;
  gpuDrawWindowStart = 0;
  gpuDrawWindowCount = 0;
  gpuDrawsPerSec = 0;
  lastGpuDrawAt = -Infinity;
}

export function noteGpuDraw(now) {
  now = gpuNow(now);
  lastGpuDrawAt = now;
  gpuDrawCount += 1;
  if (!gpuDrawWindowStart) gpuDrawWindowStart = now;
  gpuDrawWindowCount += 1;
  const dt = now - gpuDrawWindowStart;
  if (dt >= 250) {
    gpuDrawsPerSec = (gpuDrawWindowCount * 1000) / dt;
    gpuDrawWindowCount = 0;
    gpuDrawWindowStart = now;
  } else if (gpuDrawWindowCount === 1) {
    gpuDrawsPerSec = Math.max(gpuDrawsPerSec, 1);
  }
}

export function gpuDrawStats(now) {
  now = gpuNow(now);
  if (now - lastGpuDrawAt >= 1000) {
    gpuDrawsPerSec = 0;
    gpuDrawWindowCount = 0;
    gpuDrawWindowStart = now;
  } else if (gpuDrawWindowCount > 0 && gpuDrawWindowStart && now - gpuDrawWindowStart >= 250) {
    gpuDrawsPerSec = (gpuDrawWindowCount * 1000) / (now - gpuDrawWindowStart);
  }
  return {
    draws: gpuDrawCount,
    drawsPerSec: gpuDrawsPerSec,
    rendersPerSec: gpuDrawsPerSec,
    idle: gpuDrawsPerSec <= 0,
  };
}

try {
  if (typeof window !== "undefined") window.fractalsDrawStats = gpuDrawStats;
} catch (_) {}

export function applyCanvasSize(canvas, gl, dpr) {
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  let changed = false;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    changed = true;
  }
  if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
  return changed;
}

const VERT_BLIT = "#version 300 es\n" +
  "void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";

const FRAG_ACCUM = `#version 300 es
precision highp float;
uniform sampler2D uPrev;
uniform sampler2D uCurr;
uniform float uWeight;
uniform vec2 uResolution;
out vec4 fragColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec3 a = texture(uPrev, uv).rgb;
  vec3 b = texture(uCurr, uv).rgb;
  fragColor = vec4(mix(a, b, uWeight), 1.0);
}`;

const FRAG_BLIT = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uResolution;
out vec4 fragColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  fragColor = vec4(texture(uTex, uv).rgb, 1.0);
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error("engine shader: " + log);
  }
  return sh;
}

function link(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error("engine link: " + log);
  }
  return p;
}

function makeTarget(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo };
}

/* Progressive Halton accumulation for single-pass viewers (01-04). */
export function createAccum(gl) {
  let vs = null, fsAccum = null, fsBlit = null;
  let progAccum = null, progBlit = null;
  try {
    vs = compile(gl, gl.VERTEX_SHADER, VERT_BLIT);
    fsAccum = compile(gl, gl.FRAGMENT_SHADER, FRAG_ACCUM);
    progAccum = link(gl, vs, fsAccum);
    fsBlit = compile(gl, gl.FRAGMENT_SHADER, FRAG_BLIT);
    progBlit = link(gl, vs, fsBlit);
  } finally {
    if (vs) { try { gl.deleteShader(vs); } catch (_) {} }
    if (fsAccum) { try { gl.deleteShader(fsAccum); } catch (_) {} }
    if (fsBlit) { try { gl.deleteShader(fsBlit); } catch (_) {} }
  }
  let curr = null, ping = [null, null];
  let w = 0, h = 0;
  let read = 0;
  let samples = 0;
  const maxSamples = 16;

  function ensure(nw, nh) {
    if (curr && w === nw && h === nh) return;
    destroyTargets();
    w = nw; h = nh;
    curr = makeTarget(gl, w, h);
    ping = [makeTarget(gl, w, h), makeTarget(gl, w, h)];
    samples = 0;
    read = 0;
  }

  function destroyTargets() {
    const drop = (t) => {
      if (!t) return;
      if (t.fbo) gl.deleteFramebuffer(t.fbo);
      if (t.tex) gl.deleteTexture(t.tex);
    };
    drop(curr); drop(ping[0]); drop(ping[1]);
    curr = ping[0] = ping[1] = null;
  }

  function reset() { samples = 0; }

  function captureCurr() {
    ensure(gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.bindFramebuffer(gl.FRAMEBUFFER, curr.fbo);
    gl.viewport(0, 0, w, h);
  }

  function presentAccum() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(progBlit);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, ping[read].tex);
    gl.uniform1i(gl.getUniformLocation(progBlit, "uTex"), 0);
    gl.uniform2f(gl.getUniformLocation(progBlit, "uResolution"), w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function blendAndPresent() {
    ensure(w, h);
    if (samples >= maxSamples) {
      presentAccum();
      return;
    }
    const write = 1 - read;
    const n = samples + 1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ping[write].fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(progAccum);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, samples === 0 ? curr.tex : ping[read].tex);
    gl.uniform1i(gl.getUniformLocation(progAccum, "uPrev"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, curr.tex);
    gl.uniform1i(gl.getUniformLocation(progAccum, "uCurr"), 1);
    gl.uniform1f(gl.getUniformLocation(progAccum, "uWeight"), 1.0 / n);
    gl.uniform2f(gl.getUniformLocation(progAccum, "uResolution"), w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    read = write;
    samples = n;
    presentAccum();
  }

  function dispose() {
    destroyTargets();
    try { gl.deleteProgram(progAccum); gl.deleteProgram(progBlit); } catch (_) {}
  }

  return {
    reset,
    captureCurr,
    blendAndPresent,
    samples: () => samples,
    maxSamples: () => maxSamples,
    needsMore: () => samples < maxSamples,
    dispose,
  };
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function stampName(slug) {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return slug + "-" + stamp + ".png";
}

/* 2x PNG export for multi-pass viewers: enlarge the drawing buffer, render once, download. */
export async function exportHiResPNG(opts) {
  const canvas = opts.canvas;
  const scale = opts.scale || 2;
  const prevW = canvas.width;
  const prevH = canvas.height;
  const w = Math.max(1, Math.round(prevW * scale));
  const h = Math.max(1, Math.round(prevH * scale));
  holdFullResolution();
  canvas.width = w;
  canvas.height = h;
  try {
    if (opts.rebuild) opts.rebuild(w, h);
    opts.render();
    const name = opts.filename || stampName(opts.slug || "fractal");
    await new Promise((resolve) => {
      if (canvas.toBlob) {
        canvas.toBlob((blob) => {
          if (blob) downloadBlob(blob, name);
          resolve();
        }, "image/png");
      } else {
        const a = document.createElement("a");
        a.download = name;
        a.href = canvas.toDataURL("image/png");
        a.click();
        resolve();
      }
    });
    return { width: w, height: h, name };
  } finally {
    canvas.width = prevW;
    canvas.height = prevH;
    releaseFullResolution();
    if (opts.restore) opts.restore();
  }
}

/* Tiled high-res PNG: render 2x the current canvas in tiles, stitch, download. */
export async function exportTiledPNG(opts) {
  const canvas = opts.canvas;
  const gl = opts.gl;
  const renderTile = opts.renderTile;
  const scale = opts.scale || 2;
  const tile = opts.tile || 1024;
  const prevW = canvas.width;
  const prevH = canvas.height;
  holdFullResolution();
  const dpr = nativeDpr();
  const baseW = opts.baseWidth || (canvas.clientWidth > 0 ? Math.max(1, Math.round(canvas.clientWidth * dpr)) : prevW);
  const baseH = opts.baseHeight || (canvas.clientHeight > 0 ? Math.max(1, Math.round(canvas.clientHeight * dpr)) : prevH);
  const fullW = Math.max(1, Math.round(baseW * scale));
  const fullH = Math.max(1, Math.round(baseH * scale));
  const out = document.createElement("canvas");
  out.width = fullW;
  out.height = fullH;
  const ctx = out.getContext("2d");

  try {
    for (let y = 0; y < fullH; y += tile) {
      for (let x = 0; x < fullW; x += tile) {
        const tw = Math.min(tile, fullW - x);
        const th = Math.min(tile, fullH - y);
        canvas.width = tw;
        canvas.height = th;
        if (gl) gl.viewport(0, 0, tw, th);
        renderTile({
          tileX: x, tileY: fullH - y - th, tileW: tw, tileH: th,
          fullW, fullH,
        });
        ctx.drawImage(canvas, 0, 0, tw, th, x, y, tw, th);
      }
    }
  } finally {
    canvas.width = prevW;
    canvas.height = prevH;
    if (gl) gl.viewport(0, 0, prevW, prevH);
    releaseFullResolution();
    if (opts.restore) opts.restore();
  }

  const name = opts.filename || stampName(opts.slug || "fractal");
  await new Promise((resolve) => {
    if (out.toBlob) {
      out.toBlob((blob) => {
        if (blob) downloadBlob(blob, name);
        resolve();
      }, "image/png");
    } else {
      const a = document.createElement("a");
      a.download = name;
      a.href = out.toDataURL("image/png");
      a.click();
      resolve();
    }
  });
  return { width: fullW, height: fullH, name };
}

export function toggleFullscreen(el) {
  const node = el || document.documentElement;
  const doc = document;
  if (!doc.fullscreenElement) {
    const req = node.requestFullscreen || node.webkitRequestFullscreen;
    if (req) req.call(node);
  } else {
    const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
    if (exit) exit.call(doc);
  }
}

const REC_MIMES = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
  "video/mp4",
];

let projectorOn = false;
let recState = null;

function stageHost() {
  return document.querySelector(".stage") || document.getElementById("stage");
}

function syncProjectorButtons() {
  document.querySelectorAll("#projBtn").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(projectorOn));
    btn.classList.toggle("active", projectorOn);
  });
}

export function setProjectorMode(onFlag, host) {
  projectorOn = !!onFlag;
  const stage = host || stageHost();
  document.documentElement.classList.toggle("projector-mode", projectorOn);
  document.body.classList.toggle("projector-mode", projectorOn);
  if (stage) stage.classList.toggle("projector-mode", projectorOn);
  syncProjectorButtons();
  if (projectorOn) {
    const tog = (stage || document).querySelector("#teleToggle");
    if (tog && !tog.checked) {
      tog.checked = true;
      tog.dispatchEvent(new Event("change"));
    }
    const bar = (stage || document).querySelector("#telemetryBar");
    if (bar) bar.hidden = false;
  }
  return projectorOn;
}

export function toggleProjectorMode(host) {
  return setProjectorMode(!projectorOn, host);
}

export function isProjectorMode() {
  return projectorOn;
}

function pickRecorderMime() {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return "";
  for (let i = 0; i < REC_MIMES.length; i++) {
    try {
      if (MediaRecorder.isTypeSupported(REC_MIMES[i])) return REC_MIMES[i];
    } catch (_) {}
  }
  return "";
}

export function canRecordLoop() {
  return !!(typeof HTMLCanvasElement !== "undefined" &&
    HTMLCanvasElement.prototype &&
    typeof HTMLCanvasElement.prototype.captureStream === "function" &&
    typeof window.MediaRecorder === "function" &&
    pickRecorderMime());
}

function recorderExt(mime) {
  return (mime || "").indexOf("mp4") >= 0 ? "mp4" : "webm";
}

function slugFromHost(host) {
  const el = host && host.querySelector(".route-slug");
  if (el && el.textContent) return el.textContent.trim();
  const leaf = (location.pathname || "").replace(/\/+$/, "").split("/").pop() || "fractal";
  return leaf.replace(/\.html$/i, "") || "fractal";
}

function stopRecorderTracks(stream) {
  if (!stream || !stream.getTracks) return;
  stream.getTracks().forEach((t) => {
    try { t.stop(); } catch (_) {}
  });
}

function resetRecButton(btn) {
  if (!btn) return;
  btn.disabled = false;
  btn.textContent = "Rec 5s";
  btn.classList.remove("recording");
}

function finishRecorder(save) {
  const st = recState;
  if (!st || st.finishing) return;
  st.finishing = true;
  recState = null;
  if (st.timer) { clearInterval(st.timer); st.timer = 0; }
  if (st.timeout) { clearTimeout(st.timeout); st.timeout = 0; }
  const rec = st.recorder;
  let cleaned = false;
  const done = () => {
    if (cleaned) return;
    cleaned = true;
    if (st.cleanupTimer) { clearTimeout(st.cleanupTimer); st.cleanupTimer = 0; }
    if (rec) {
      try { rec.removeEventListener("stop", done); } catch (_) {}
      try { rec.removeEventListener("error", onErr); } catch (_) {}
      if (st.onData) {
        try { rec.removeEventListener("dataavailable", st.onData); } catch (_) {}
      }
    }
    stopRecorderTracks(st.stream);
    st.stream = null;
    if (save && st.chunks.length) {
      const blob = new Blob(st.chunks, { type: st.mime || "video/webm" });
      downloadBlob(blob, slugFromHost(st.host) + "-loop." + recorderExt(st.mime));
    }
    st.chunks.length = 0;
    resetRecButton(st.btn);
    releaseFullResolution();
  };
  const onErr = () => { save = false; done(); };
  st.cleanupTimer = setTimeout(done, 1600);
  if (rec) {
    rec.addEventListener("stop", done, { once: true });
    rec.addEventListener("error", onErr, { once: true });
  }
  if (rec && rec.state !== "inactive") {
    try { rec.stop(); } catch (_) { done(); }
  } else {
    done();
  }
}

export function startLoopRecord(host, btn) {
  if (recState) return;
  if (!canRecordLoop()) return;
  const canvas = host && (host.querySelector("canvas.gl") || host.querySelector("canvas"));
  if (!canvas) return;
  const mime = pickRecorderMime();
  let stream = null;
  try {
    stream = canvas.captureStream(30);
  } catch (_) {
    return;
  }
  let recorder = null;
  try {
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch (_) {
    stopRecorderTracks(stream);
    return;
  }
  const chunks = [];
  const onData = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };
  recorder.addEventListener("dataavailable", onData);
  holdFullResolution();
  recState = {
    host, btn, stream, recorder, chunks, onData,
    mime: recorder.mimeType || mime,
    timer: 0, timeout: 0, cleanupTimer: 0, left: 5, finishing: false,
  };
  if (btn) {
    btn.disabled = true;
    btn.classList.add("recording");
    btn.textContent = "Rec 5s...";
  }
  try { recorder.start(200); } catch (_) {
    stopRecorderTracks(stream);
    recState = null;
    releaseFullResolution();
    resetRecButton(btn);
    return;
  }
  recState.timer = setInterval(() => {
    if (!recState) return;
    recState.left -= 1;
    if (recState.btn && recState.left > 0) recState.btn.textContent = recState.left + "s";
    else if (recState.btn && recState.left <= 0) recState.btn.textContent = "Saving";
  }, 1000);
  recState.timeout = setTimeout(() => { finishRecorder(true); }, 5000);
}

function mountLoopRecorder(host, signal) {
  const saveBtn = host.querySelector("#saveBtn");
  if (!saveBtn) return;
  let btn = host.querySelector("#recBtn");
  if (!canRecordLoop()) {
    if (btn) btn.hidden = true;
    return;
  }
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = "recBtn";
    btn.className = saveBtn.className.replace(/\bprimary\b/, "").trim() || "btn";
    btn.textContent = "Rec 5s";
    btn.title = "Record a 5-second 30fps canvas loop";
    btn.setAttribute("aria-label", "Record 5s loop");
    saveBtn.insertAdjacentElement("afterend", btn);
  }
  btn.hidden = false;
  btn.addEventListener("click", () => { startLoopRecord(host, btn); }, signal ? { signal } : undefined);
}

function mountSharedLayer(host, opts) {
  const signal = opts && opts.signal;
  const projBtn = host.querySelector("#projBtn");
  if (projBtn) {
    projBtn.addEventListener("click", () => { toggleProjectorMode(host); }, signal ? { signal } : undefined);
  }
  syncProjectorButtons();
  mountLoopRecorder(host, signal);
  const clear = () => {
    if (recState) finishRecorder(false);
    setProjectorMode(false, host);
  };
  if (signal) signal.addEventListener("abort", clear);
  window.addEventListener("pagehide", clear, signal ? { signal } : undefined);
}

export function bindStandardHotkeys(opts) {
  const signal = opts.signal;
  const on = (type, fn) => window.addEventListener(type, fn, signal ? { signal } : undefined);
  on("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isFormField(e.target) || isFormField(document.activeElement)) return;
    if (e.repeat && e.code !== "Space") return;
    const k = (e.key || "").toLowerCase();
    if (e.code === "Space") {
      if (e.target && e.target.tagName === "BUTTON") return;
      e.preventDefault();
      if (opts.onSpace) opts.onSpace(e);
      return;
    }
    if (k === "r") { e.preventDefault(); if (opts.onR) opts.onR(e); }
    else if (k === "h") { e.preventDefault(); if (opts.onH) opts.onH(e); }
    else if (k === "f") { e.preventDefault(); if (opts.onF) opts.onF(e); }
    else if (k === "m") { e.preventDefault(); if (opts.onM) opts.onM(e); }
    else if (k === "d") { e.preventDefault(); if (opts.onD) opts.onD(e); }
    else if (k === "c") { e.preventDefault(); if (opts.onC) opts.onC(e); }
    else if (k === "s") { e.preventDefault(); if (opts.onS) opts.onS(e); }
    else if (k === "p") {
      const tour = window.fractalsTour;
      if (tour && typeof tour.active === "function" && tour.active()) return;
      e.preventDefault();
      togglePerfHud();
    }
    else if (e.key === "[" || e.key === "]") {
      if (viewerToolsHotkeys(e)) return;
    }
    else if (opts.onExtra) opts.onExtra(e);
  });
}

export function chromeMarkup() {
  return `<div class="telemetry" id="telemetryBar" hidden></div>
<button class="h-touch" id="hTouchBtn" type="button" title="Hide or show controls (H)" aria-label="[H] Hide or show controls">[H]</button>
<button class="proj-btn" id="projBtn" type="button" title="Projector mode (P)" aria-label="[P] Toggle projector mode" aria-pressed="false">[P]</button>`;
}

export function modePanelMarkup() {
  return `<section class="group">
      <h2>View Mode</h2>
      <div class="seg" id="modeViewSeg" role="group" aria-label="ART MATH DEBUG">
        <button type="button" data-vismode="0">ART</button>
        <button type="button" data-vismode="1">MATH</button>
        <button type="button" data-vismode="2">DEBUG</button>
      </div>
      <div class="row"><label for="teleToggle">Telemetry</label><label class="switch"><input type="checkbox" id="teleToggle"><span class="track"></span></label></div>
    </section>`;
}

export function mountChrome(host, opts) {
  const signal = opts.signal;
  const on = (target, type, fn) => target.addEventListener(type, fn, signal ? { signal } : undefined);
  if (!host.querySelector("#telemetryBar")) {
    host.insertAdjacentHTML("beforeend", chromeMarkup());
  } else if (!host.querySelector("#projBtn")) {
    host.insertAdjacentHTML("beforeend",
      '<button class="proj-btn" id="projBtn" type="button" title="Projector mode (P)" aria-label="[P] Toggle projector mode" aria-pressed="false">[P]</button>');
  }
  const bar = host.querySelector("#telemetryBar");
  const hBtn = host.querySelector("#hTouchBtn");
  const panel = host.querySelector("#panel");
  let telemetryOn = false;
  let visMode = 0;
  let heat = false;

  function syncModeButtons() {
    host.querySelectorAll("#modeViewSeg button").forEach((b) => {
      const pressed = Number(b.dataset.vismode) === visMode;
      b.setAttribute("aria-pressed", String(pressed));
      b.classList.toggle("active", pressed);
    });
    const tog = host.querySelector("#teleToggle");
    if (tog) tog.checked = telemetryOn;
  }

  function setTelemetry(onFlag) {
    telemetryOn = !!onFlag;
    if (bar) bar.hidden = !telemetryOn;
    syncModeButtons();
    paintTelemetry();
  }

  function paintTelemetry() {
    if (!bar || !telemetryOn) return;
    const line = opts.getTelemetry ? opts.getTelemetry() : "";
    bar.textContent = line;
  }

  function setMode(m) {
    visMode = ((m % 3) + 3) % 3;
    syncModeButtons();
    announce("View mode " + MODE_NAMES[visMode]);
    if (opts.onMode) opts.onMode(visMode);
    paintTelemetry();
    scheduleActiveHash();
  }

  function cycleMode() { setMode(visMode + 1); }

  function setHeat(v) {
    heat = !!v;
    if (opts.onHeat) opts.onHeat(heat);
    paintTelemetry();
  }

  function toggleHeat() { setHeat(!heat); }

  host.querySelectorAll("#modeViewSeg button").forEach((b) => {
    on(b, "click", () => setMode(Number(b.dataset.vismode)));
  });
  const tog = host.querySelector("#teleToggle");
  if (tog) on(tog, "change", () => setTelemetry(tog.checked));

  if (hBtn) {
    on(hBtn, "click", () => {
      if (opts.onToggleUI) opts.onToggleUI();
    });
  }

  if (panel && window.innerWidth < 1024) {
    panel.classList.add("drawer");
  }

  mountSharedLayer(host, opts);
  applyEmbedMode();
  mountAcademicChrome(host, opts);
  mountA11yChrome(host, opts);
  // A full reset keeps reduced motion paused and refreshes the view clock in the link.
  host.addEventListener("click", (e) => {
    if (!e.target || !e.target.closest || !e.target.closest("#resetAllBtn, #resetBtn")) return;
    const hs = getActiveHashState();
    if (!hs) return;
    if (prefersReducedMotion()) applyReducedMotionDefaults(host);
    hs.schedule();
  }, signal ? { signal } : false);
  // Reduced motion starts with speed 0. Pressing play restarts at the default speed.
  if (prefersReducedMotion()) {
    const resume = () => {
      const before = getActiveHashState();
      const st0 = before && before.getState ? before.getState() : null;
      if (!st0 || st0.anim || st0.speed !== 0) return;
      setTimeout(() => {
        if (signal && signal.aborted) return;
        const hs = getActiveHashState();
        const st = hs && hs.getState ? hs.getState() : null;
        if (!st || !st.anim || st.speed !== 0 || !(hs.defaults.speed > 0)) return;
        const slider = host.querySelector('[data-range="speed"], #speed');
        if (!slider) return;
        slider.value = String(hs.defaults.speed);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        slider.dispatchEvent(new Event("change", { bubbles: true }));
        if (st.speed !== hs.defaults.speed && hs.applyLive) hs.applyLive({ speed: hs.defaults.speed });
        hs.schedule();
      }, 0);
    };
    const so = signal ? { signal, capture: true } : true;
    host.addEventListener("click", (e) => { if (e.target && e.target.closest && e.target.closest("#playBtn")) resume(); }, so);
    window.addEventListener("keydown", (e) => { if (e.code === "Space" && !e.repeat && !isFormField(e.target)) resume(); }, so);
  }
  mountViewerTools(host, opts);
  bindVisModeHash({
    get: () => visMode,
    set: (m) => { setMode(m); },
  });
  if (signal) {
    signal.addEventListener("abort", () => { bindVisModeHash(null); });
  }
  syncModeButtons();
  return {
    setMode, cycleMode, setHeat, toggleHeat, setTelemetry, paintTelemetry,
    getMode: () => visMode,
    getHeat: () => heat,
    telemetryOn: () => telemetryOn,
  };
}

export function injectModePanel(host) {
  const body = host.querySelector("#panelBody") || host.querySelector(".panel-body");
  if (!body || host.querySelector("#modeViewSeg")) return;
  const exportGroup = Array.from(body.querySelectorAll("section.group")).find((s) => {
    const h = s.querySelector("h2");
    return h && /export/i.test(h.textContent || "");
  });
  const wrap = document.createElement("div");
  wrap.innerHTML = modePanelMarkup();
  const node = wrap.firstElementChild;
  if (exportGroup) body.insertBefore(node, exportGroup);
  else body.appendChild(node);
}

export function updateHint(host) {
  const hint = host.querySelector(".hint");
  if (!hint) return;
  const slug = slugFromHost(host);
  let extra = "<kbd>V</kbd> presets / ";
  if (slug === "supersingular-isogeny-expander" || slug === "genus2-richelot-humbert") {
    extra += "<kbd>I</kbd> impulse / ";
  }
  if (slug === "hqc-syndrome-decoding" || slug === "fri-polynomial-folding") {
    extra += "<kbd>N</kbd> new / ";
  }
  hint.innerHTML =
    "<kbd>Space</kbd> play / pause / <kbd>R</kbd> reset / <kbd>H</kbd> hide / " +
    "<kbd>F</kbd> fullscreen / <kbd>M</kbd> ART MATH DEBUG / <kbd>D</kbd> heatmap / " +
    extra +
    "<kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / <kbd>P</kbd> perf HUD / " +
    "<kbd>[</kbd> <kbd>]</kbd> entries / <kbd>Esc</kbd> index";
}

/* 3x3 helpers for LWE operator norms.
 * Raymarching uses the Frobenius bound ||B||_2 <= ||B||_F.
 * Power iteration estimates the spectral norm for telemetry only. */
export function mat3Mul(a, b) {
  const o = new Array(9);
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      o[c * 3 + r] = a[0 * 3 + r] * b[c * 3 + 0] + a[1 * 3 + r] * b[c * 3 + 1] + a[2 * 3 + r] * b[c * 3 + 2];
    }
  }
  return o;
}

export function mat3Transpose(a) {
  return [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
}

// Frobenius norm of a 3x3 matrix, with no scale guard. An earlier version
// multiplied by (1 + 1e-12), an undocumented upward nudge smaller than one
// binary32 ulp, so it never changed a float32 shader value but shifted the
// float64 readout away from the true norm (sqrt(3) at skew 0).
export function frobeniusNorm(m) {
  return Math.hypot(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);
}

export function largestSingularValue(m) {
  const ata = mat3Mul(mat3Transpose(m), m);
  // Largest eigenvalue of the symmetric Gram matrix in closed form. Near
  // skew 0 the eigenvalues nearly coincide, where a short power iteration
  // has not converged.
  const a = ata[0], b = ata[4], c = ata[8];
  const d = ata[1], e = ata[5], f = ata[2];
  const q = (a + b + c) / 3;
  const off = d * d + e * e + f * f;
  if (off === 0) return Math.sqrt(Math.max(a, b, c, 1e-12));
  const p = Math.sqrt(((a - q) ** 2 + (b - q) ** 2 + (c - q) ** 2 + 2 * off) / 6);
  const x = (a - q) / p, y = (b - q) / p, z = (c - q) / p;
  const xy = d / p, yz = e / p, xz = f / p;
  const det = x * (y * z - yz * yz) - xy * (xy * z - yz * xz) + xz * (xy * yz - y * xz);
  const phi = Math.acos(Math.max(-1, Math.min(1, det / 2))) / 3;
  const lambda = q + 2 * p * Math.cos(phi);
  return Math.sqrt(Math.max(lambda, 1e-12));
}

export function buildLweBasis(s) {
  // Match GLSL column-major mat3 constructors in lwe.js.
  const U = [
    1.0, 0.0, 0.0,
    0.62 * s, 1.0, 0.0,
    0.34 * s, 0.52 * s, 1.0,
  ];
  const L = [
    1.0, 0.28 * s, -0.18 * s,
    0.0, 1.0, 0.32 * s,
    0.0, 0.0, 1.0,
  ];
  const Uinv = [
    1.0, 0.0, 0.0,
    -0.62 * s, 1.0, 0.0,
    -0.34 * s + 0.3224 * s * s, -0.52 * s, 1.0,
  ];
  const Linv = [
    1.0, -0.28 * s, 0.18 * s + 0.0896 * s * s,
    0.0, 1.0, -0.32 * s,
    0.0, 0.0, 1.0,
  ];
  const B = mat3Mul(U, L);
  const Binv = mat3Mul(Linv, Uinv);
  return {
    B, Binv,
    specB: frobeniusNorm(B),
    specBinv: frobeniusNorm(Binv),
    specBPower: largestSingularValue(B),
    specBinvPower: largestSingularValue(Binv),
  };
}

export const GLSL_HEAT = `
uniform float uCbPal;
vec3 cividisRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.000, 0.135, 0.305);
  vec3 c1 = vec3(0.255, 0.314, 0.424);
  vec3 c2 = vec3(0.478, 0.490, 0.431);
  vec3 c3 = vec3(0.737, 0.682, 0.424);
  vec3 c4 = vec3(0.996, 0.909, 0.145);
  if (t < 0.25) return mix(c0, c1, t / 0.25);
  if (t < 0.50) return mix(c1, c2, (t - 0.25) / 0.25);
  if (t < 0.75) return mix(c2, c3, (t - 0.50) / 0.25);
  return mix(c3, c4, (t - 0.75) / 0.25);
}
vec3 heatRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  if (uCbPal > 0.5) return cividisRamp(t);
  vec3 c0 = vec3(0.02, 0.02, 0.08);
  vec3 c1 = vec3(0.05, 0.35, 0.85);
  vec3 c2 = vec3(0.10, 0.90, 0.35);
  vec3 c3 = vec3(0.98, 0.85, 0.12);
  vec3 c4 = vec3(0.95, 0.12, 0.08);
  if (t < 0.25) return mix(c0, c1, t / 0.25);
  if (t < 0.50) return mix(c1, c2, (t - 0.25) / 0.25);
  if (t < 0.75) return mix(c2, c3, (t - 0.50) / 0.25);
  return mix(c3, c4, (t - 0.75) / 0.25);
}
`;

export const GLSL_AGX = `
vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 agxTone(vec3 col) {
  const mat3 agxMat = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agxMatInv = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  col = agxMat * col;
  col = clamp(log2(max(col, vec3(1e-10))), -12.47393, 4.026069);
  col = (col + 12.47393) / (4.026069 + 12.47393);
  col = agxContrast(col);
  col = agxMatInv * col;
  return clamp(col, 0.0, 1.0);
}
`;

export { GLSL_SAFEGUARDED_BISECT, GLSL_DOUBLE_FLOAT, kahanSum, createKahanAccumulator, safeguardedBisect, assessParameterReliability };
