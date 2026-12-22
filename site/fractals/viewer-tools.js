/* Shared in-viewer tools for fractals.desync.us.
 * Preset switcher, named snapshots, Reset, and optional performance HUD.
 * Zero storage. Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { fractals } from "./registry.js?v=42";
import { getActiveHashState } from "./hash-state.js?v=42";
import { snapshotsFor } from "./snapshots.js?v=42";

function prefersReducedMotion() {
  try {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (_) {
    return false;
  }
}

const GLIDE_MS = 720;
const CAMERA_KEYS = {
  zoom: 1, panX: 1, panY: 1, yawOff: 1, pitchOff: 1, zFree: 1,
};

let hudOn = false;
let hudRaf = 0;
let hudLast = 0;
let hudFrames = 0;
let hudFps = 0;
let glideRaf = 0;
let glideToken = 0;

function currentSlug() {
  const path = (location.pathname || "").replace(/\/+$/, "");
  const leaf = path.split("/").pop() || "";
  return leaf.replace(/\.html$/i, "");
}

function currentEntry() {
  const slug = currentSlug();
  for (let i = 0; i < fractals.length; i++) {
    if (fractals[i].slug === slug) return fractals[i];
  }
  return fractals[0];
}

function jumpToSlug(slug) {
  if (!slug || slug === currentSlug()) return;
  try {
    window.dispatchEvent(new CustomEvent("fractals-jump", { detail: { slug: slug } }));
  } catch (_) {}
}

function neighborSlug(dir) {
  const cur = currentEntry();
  let idx = 0;
  for (let i = 0; i < fractals.length; i++) {
    if (fractals[i].slug === cur.slug) idx = i;
  }
  const next = (idx + dir + fractals.length) % fractals.length;
  return fractals[next].slug;
}

function readMath() {
  const hs = getActiveHashState();
  if (!hs) return {};
  const state = hs.getState ? hs.getState() : {};
  const out = {};
  const fields = hs.fields || [];
  for (let i = 0; i < fields.length; i++) out[fields[i].key] = state[fields[i].key];
  return out;
}

function lerp(a, b, u) {
  return a + (b - a) * u;
}

function cancelGlide() {
  glideToken += 1;
  if (glideRaf) {
    cancelAnimationFrame(glideRaf);
    glideRaf = 0;
  }
}

export function glideToState(target) {
  const hs = getActiveHashState();
  if (!hs || !target) return;
  cancelGlide();
  const dest = Object.assign({}, readMath(), target);
  if (prefersReducedMotion() || !hs.applyLive) {
    if (hs.applyLive) hs.applyLive(dest);
    try { window.dispatchEvent(new Event("fractals-live-apply")); } catch (_) {}
    return;
  }
  const from = readMath();
  const token = glideToken;
  const start = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
  if (hs.pauseWrites) hs.pauseWrites(true);
  function frame(now) {
    if (token !== glideToken) return;
    const u = Math.min(1, (now - start) / GLIDE_MS);
    const mixed = {};
    const keys = Object.keys(dest);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const a = from[k];
      const b = dest[k];
      if (CAMERA_KEYS[k] && typeof a === "number" && typeof b === "number") mixed[k] = lerp(a, b, u);
      else mixed[k] = u < 1 ? a : b;
      if (u >= 1) mixed[k] = b;
    }
    hs.applyLive(mixed);
    if (u < 1) glideRaf = requestAnimationFrame(frame);
    else {
      glideRaf = 0;
      if (hs.pauseWrites) hs.pauseWrites(false);
      if (hs.flush) hs.flush();
    }
  }
  glideRaf = requestAnimationFrame(frame);
}

function defaultState() {
  const hs = getActiveHashState();
  if (!hs || !hs.defaults) return {};
  return Object.assign({}, hs.defaults);
}

function canvasScale() {
  const canvas = document.querySelector(".stage canvas.gl, .stage canvas");
  if (!canvas) return 1;
  const cssW = Math.max(1, canvas.clientWidth || 1);
  const dpr = window.devicePixelRatio || 1;
  return canvas.width / (cssW * dpr);
}

function accumText() {
  const perf = window.fractalsPerf;
  if (perf && typeof perf.accum === "function") {
    const a = perf.accum() || {};
    const n = a.n | 0;
    const max = a.max | 0;
    if (max > 0) return n >= max ? (max + "/" + max + " idle") : (n + "/" + max);
  }
  return "n/a";
}

function stopHudLoop() {
  if (hudRaf) {
    cancelAnimationFrame(hudRaf);
    hudRaf = 0;
  }
}

function paintHud(host) {
  const el = host.querySelector("#perfHud");
  if (!el || !hudOn) return;
  const scale = canvasScale();
  el.textContent = "FPS " + hudFps.toFixed(0) + "  scale " + scale.toFixed(2) + "x  accum " + accumText();
}

function startHudLoop(host) {
  stopHudLoop();
  hudLast = 0;
  hudFrames = 0;
  function tick(now) {
    if (!hudOn) { hudRaf = 0; return; }
    if (!hudLast) hudLast = now;
    hudFrames += 1;
    const dt = now - hudLast;
    if (dt >= 250) {
      hudFps = (hudFrames * 1000) / dt;
      hudFrames = 0;
      hudLast = now;
      paintHud(host);
    }
    hudRaf = requestAnimationFrame(tick);
  }
  hudRaf = requestAnimationFrame(tick);
}

export function setPerfHud(onFlag, host) {
  hudOn = !!onFlag;
  const root = host || document.querySelector(".stage");
  const el = root && root.querySelector("#perfHud");
  const btn = root && root.querySelector("#perfHudBtn");
  if (el) el.hidden = !hudOn;
  if (btn) {
    btn.setAttribute("aria-pressed", String(hudOn));
    btn.classList.toggle("active", hudOn);
  }
  if (hudOn && root) {
    paintHud(root);
    startHudLoop(root);
  } else {
    stopHudLoop();
  }
  return hudOn;
}

export function togglePerfHud(host) {
  return setPerfHud(!hudOn, host);
}

export function isPerfHudOn() {
  return hudOn;
}

function injectHeader(host) {
  const bar = host.querySelector(".viewer-bar");
  if (!bar || host.querySelector("#entrySwitch")) return;
  const wrap = document.createElement("label");
  wrap.className = "entry-switch-wrap";
  wrap.setAttribute("for", "entrySwitch");
  const sel = document.createElement("select");
  sel.id = "entrySwitch";
  sel.className = "entry-switch";
  sel.setAttribute("aria-label", "Jump to another instrument");
  const cur = currentSlug();
  for (let i = 0; i < fractals.length; i++) {
    const opt = document.createElement("option");
    opt.value = fractals[i].slug;
    opt.textContent = fractals[i].index + "  " + fractals[i].title;
    if (fractals[i].slug === cur) opt.selected = true;
    sel.appendChild(opt);
  }
  wrap.appendChild(sel);
  const route = bar.querySelector(".bar-route");
  if (route && route.nextSibling) bar.insertBefore(wrap, route.nextSibling);
  else bar.appendChild(wrap);
}

function injectPanel(host) {
  const body = host.querySelector("#panelBody") || host.querySelector(".panel-body");
  if (!body || host.querySelector("#snapshotSeg")) return;
  const slug = currentSlug();
  const shots = snapshotsFor(slug);
  const section = document.createElement("section");
  section.className = "group";
  section.id = "snapshotGroup";
  const title = document.createElement("h2");
  title.textContent = "Snapshots";
  section.appendChild(title);
  const seg = document.createElement("div");
  seg.className = "seg";
  seg.id = "snapshotSeg";
  for (let i = 0; i < shots.length; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.snapshot = shots[i].id;
    b.textContent = shots[i].name;
    seg.appendChild(b);
  }
  const reset = document.createElement("button");
  reset.type = "button";
  reset.id = "resetSnapBtn";
  reset.textContent = "Reset";
  reset.title = "Restore default camera and parameters";
  seg.appendChild(reset);
  section.appendChild(seg);
  const hudRow = document.createElement("div");
  hudRow.className = "row";
  hudRow.innerHTML = '<label for="perfHudBtn">Perf HUD</label>';
  const hudBtn = document.createElement("button");
  hudBtn.type = "button";
  hudBtn.id = "perfHudBtn";
  hudBtn.className = "btn";
  hudBtn.textContent = "[ HUD ]";
  hudBtn.title = "Toggle performance HUD (P)";
  hudBtn.setAttribute("aria-pressed", "false");
  hudRow.appendChild(hudBtn);
  section.appendChild(hudRow);
  body.insertBefore(section, body.firstChild);
}

function injectHud(host) {
  if (host.querySelector("#perfHud")) return;
  const el = document.createElement("div");
  el.id = "perfHud";
  el.className = "perf-hud";
  el.hidden = true;
  el.setAttribute("aria-live", "off");
  host.appendChild(el);
}

export function mountViewerTools(host, opts) {
  if (!host) return;
  const signal = opts && opts.signal;
  injectHeader(host);
  injectPanel(host);
  injectHud(host);
  const on = (target, type, fn) => {
    if (!target) return;
    target.addEventListener(type, fn, signal ? { signal } : undefined);
  };
  const sel = host.querySelector("#entrySwitch");
  on(sel, "change", () => { if (sel) jumpToSlug(sel.value); });
  const shots = snapshotsFor(currentSlug());
  host.querySelectorAll("#snapshotSeg [data-snapshot]").forEach((btn) => {
    on(btn, "click", () => {
      const id = btn.dataset.snapshot;
      for (let i = 0; i < shots.length; i++) {
        if (shots[i].id === id) {
          glideToState(shots[i].state);
          break;
        }
      }
    });
  });
  on(host.querySelector("#resetSnapBtn"), "click", () => { glideToState(defaultState()); });
  on(host.querySelector("#perfHudBtn"), "click", () => { togglePerfHud(host); });
  if (signal) {
    signal.addEventListener("abort", () => {
      cancelGlide();
      setPerfHud(false, host);
    });
  }
}

function isTypingTarget(el) {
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

export function viewerToolsHotkeys(e) {
  if (!e) return false;
  if (isTypingTarget(e.target) || isTypingTarget(document.activeElement)) return false;
  const key = e.key;
  if (key === "[" || key === "]") {
    e.preventDefault();
    jumpToSlug(neighborSlug(key === "]" ? 1 : -1));
    return true;
  }
  return false;
}
