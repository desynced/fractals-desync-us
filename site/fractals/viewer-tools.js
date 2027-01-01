/* Shared in-viewer tools for fractals.desync.us.
 * Preset switcher, named snapshots, Reset, paired exact numeric inputs with
 * domain units, Import/Export Recipe JSON (replays in the CLI), numerical
 * reliability reporting, and optional performance HUD.
 * Zero storage. Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { metaForLoadedAssets, ASSET_V } from "./a11y.js?v=80";
import { fractals } from "./registry.js?v=80";
import { getActiveHashState, wrapYaw, isPeriodicYaw } from "./hash-state.js?v=80";
import { snapshotsFor } from "./snapshots.js?v=80";
import { assessParameterReliability, unitForParam } from "./numerical.js?v=80";
import { MAX_RECIPE_BYTES, utf8ByteLength } from "./research/custom-runner-core.js";
import { buildRecipeObject, parseRecipeJson, applyRecipeToState, checkRecipeCombination, entryForSlug, DIAGNOSTIC_CLI_ENTRIES } from "./recipe.js?v=80";
import { mountCompareMode } from "./compare-mode.js?v=80";
import { mountExperimentDrawer } from "./experiments/drawer.js";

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

const ZOOM_BOUNDS = {
  "twin-spiral-kleinian-column": [0.45, 24.0],
  "henon-atanh-bifolium-totem": [0.2, 60.0],
  "mandelbox-cathedral": [0.45, 4.5],
  "quaternion-julia-4d": [0.45, 4.2],
  "apollonian-crystal-tunnel": [0.55, 2.4],
  "hyperbolic-modular-honeycomb": [0.45, 4.5],
  "lwe-lattice-horizon": [0.55, 2.4],
  "delay-differential-silk-attractor": [0.45, 4.2],
  "supersingular-isogeny-expander": [0.45, 3.8],
  "fricke-vogt-quasicrystal-cavity": [0.45, 4.8],
  "hqc-syndrome-decoding": [0.45, 3.6],
  "fri-polynomial-folding": [0.45, 3.6],
  "genus2-richelot-humbert": [0.45, 3.6],
  "multivariate-quadric-trapdoor": [0.45, 4.8],
  "slh-dsa-hypertree": [0.45, 4.8],
  "falcon-fndsa-lattice": [0.45, 4.8],
  "fhe-noise-budget-cliff": [0.45, 4.8],
  "tropical-padic-tree": [0.45, 4.8],
};

let hudOn = false;
let hudTimer = 0;
let glideRaf = 0;
let glideToken = 0;
let glidePausedWrites = false;
let cachedBuildMeta = null;
let buildMetaPromise = null;

function fetchBuildMetaOnce() {
  if (cachedBuildMeta) return Promise.resolve(cachedBuildMeta);
  if (buildMetaPromise) return buildMetaPromise;
  if (typeof fetch !== "function") {
    cachedBuildMeta = { assetVersion: ("v" + ASSET_V), commit: null };
    return Promise.resolve(cachedBuildMeta);
  }
  buildMetaPromise = fetch("/build-meta.json", { cache: "no-store" })
    .then((r) => (r && r.ok ? r.json() : null))
    .then(metaForLoadedAssets)
    .then((j) => {
      cachedBuildMeta = {
        assetVersion: (j && j.assetVersion) || ("v" + ASSET_V),
        commit: (j && j.commit && j.commit !== "stamped-at-deploy") ? String(j.commit) : null,
      };
      return cachedBuildMeta;
    })
    .catch(() => {
      cachedBuildMeta = { assetVersion: ("v" + ASSET_V), commit: null };
      return cachedBuildMeta;
    });
  return buildMetaPromise;
}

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
  if (glidePausedWrites) {
    glidePausedWrites = false;
    const hs = getActiveHashState();
    if (hs && hs.pauseWrites) hs.pauseWrites(false);
    if (hs && hs.schedule) hs.schedule();
  }
}

function applyStateNow(target) {
  const hs = getActiveHashState();
  if (!hs || !target) return;
  cancelGlide();
  const dest = Object.assign({}, readMath(), target);
  if (hs.applyLive) hs.applyLive(dest);
  if (hs.flush) hs.flush();
  try { window.dispatchEvent(new Event("fractals-live-apply")); } catch (_) {}
}

export function glideToState(target) {
  const hs = getActiveHashState();
  if (!hs || !target) return;
  cancelGlide();
  const dest = Object.assign({}, readMath(), target);
  if (prefersReducedMotion() || !hs.applyLive) {
    if (hs.applyLive) hs.applyLive(dest);
    if (hs.flush) hs.flush();
    try { window.dispatchEvent(new Event("fractals-live-apply")); } catch (_) {}
    return;
  }
  const from = readMath();
  const token = glideToken;
  const start = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
  if (hs.pauseWrites) { hs.pauseWrites(true); glidePausedWrites = true; }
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
      glidePausedWrites = false;
      if (hs.pauseWrites) hs.pauseWrites(false);
      if (hs.flush) hs.flush();
      try { window.dispatchEvent(new Event("fractals-live-apply")); } catch (_) {}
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

function accumParts() {
  const perf = window.fractalsPerf;
  if (perf && typeof perf.accum === "function") {
    const a = perf.accum() || {};
    const n = a.n | 0;
    const max = a.max | 0;
    if (max > 0) return { n: n, max: max, text: n + "/" + max };
  }
  return { n: 0, max: 0, text: "n/a" };
}

function stopHudLoop() {
  if (hudTimer) {
    clearTimeout(hudTimer);
    hudTimer = 0;
  }
}

function paintHud(host) {
  const el = host.querySelector("#perfHud");
  if (!el || !hudOn) return;
  const scale = canvasScale();
  const stats = (typeof window !== "undefined" && window.fractalsDrawStats)
    ? window.fractalsDrawStats()
    : { drawsPerSec: 0 };
  const draws = Math.max(0, stats.drawsPerSec || 0);
  const accum = accumParts();
  const idle = draws <= 0;
  el.textContent = (idle ? "IDLE" : "LIVE")
    + " | " + draws.toFixed(0) + " renders/s"
    + " | SCALE " + scale.toFixed(2)
    + " | SAMPLES " + accum.text;
}

function startHudLoop(host) {
  stopHudLoop();
  function tick() {
    if (!hudOn) { hudTimer = 0; return; }
    paintHud(host);
    hudTimer = setTimeout(tick, 250);
  }
  tick();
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

function clampVal(v, lo, hi) {
  if (lo != null && v < lo) return lo;
  if (hi != null && v > hi) return hi;
  return v;
}

const TROPICAL_PRIMES = [2, 3, 5];

function isTropicalPrimeSlider(slug, key, slider) {
  return slug === "tropical-padic-tree" && key === "primeIdx" && !!slider;
}

function isLogZoomSlider(slug, key, slider) {
  if (key !== "zoom" || !slider) return false;
  const mn = parseFloat(slider.min);
  const mx = parseFloat(slider.max);
  return mn === 0 && mx === 1 && !!ZOOM_BOUNDS[slug];
}

function sliderToNumericValue(slug, key, slider) {
  const raw = parseFloat(slider.value);
  if (!Number.isFinite(raw)) return 0;
  if (isTropicalPrimeSlider(slug, key, slider)) {
    return TROPICAL_PRIMES[clampVal(Math.round(raw), 0, TROPICAL_PRIMES.length - 1)] || 3;
  }
  if (isLogZoomSlider(slug, key, slider)) {
    const zb = ZOOM_BOUNDS[slug];
    const z = Math.exp(Math.log(zb[0]) + raw * (Math.log(zb[1]) - Math.log(zb[0])));
    return Number(z.toFixed(3));
  }
  return raw;
}

function numericBoundsForSlider(slug, key, slider) {
  if (isTropicalPrimeSlider(slug, key, slider)) {
    return { min: 2, max: 5, step: 1 };
  }
  if (isLogZoomSlider(slug, key, slider)) {
    const zb = ZOOM_BOUNDS[slug];
    return { min: zb[0], max: zb[1], step: 0.01 };
  }
  const min = parseFloat(slider.min);
  const max = parseFloat(slider.max);
  const step = parseFloat(slider.step);
  return {
    min: Number.isFinite(min) ? min : -1e6,
    max: Number.isFinite(max) ? max : 1e6,
    step: Number.isFinite(step) && step > 0 ? step : 0.01,
  };
}

function numericToSliderValue(slug, key, val, slider) {
  if (isTropicalPrimeSlider(slug, key, slider)) {
    if (val <= 2.5) return 0;
    if (val <= 4.0) return 1;
    return 2;
  }
  if (isLogZoomSlider(slug, key, slider)) {
    const zb = ZOOM_BOUNDS[slug];
    const z = clampVal(val, zb[0], zb[1]);
    return clampVal((Math.log(z) - Math.log(zb[0])) / (Math.log(zb[1]) - Math.log(zb[0])), 0, 1);
  }
  const mn = parseFloat(slider.min);
  const mx = parseFloat(slider.max);
  return clampVal(val, Number.isFinite(mn) ? mn : val, Number.isFinite(mx) ? mx : val);
}

// The numeric box is an editable view of canonical state, so it carries the
// exact value. Rounded text stays in the slider readout labels.
function formatNumInput(v) {
  if (!Number.isFinite(v)) return "";
  return v === 0 ? "0" : String(v);
}

function stateField(key) {
  const hs = getActiveHashState();
  const fields = (hs && hs.fields) || [];
  for (let i = 0; i < fields.length; i++) if (fields[i].key === key) return fields[i];
  return null;
}

function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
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
  title.textContent = "Snapshots & Recipe";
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

  const recipeRow = document.createElement("div");
  recipeRow.className = "actions recipe-actions";
  const recipeTitle = DIAGNOSTIC_CLI_ENTRIES.indexOf(entryForSlug(slug)) >= 0
    ? "Export Recipe JSON (the CLI runs a separate diagnostic probe for this entry)"
    : "Export Recipe JSON (the CLI replays the same model result)";
  recipeRow.innerHTML =
    '<button type="button" class="btn" id="exportRecipeBtn" title="' + recipeTitle + '">[ export recipe ]</button>' +
    '<button type="button" class="btn" id="importRecipeBtn" title="Import Recipe JSON from file or clipboard">[ import recipe ]</button>' +
    '<input type="file" id="importRecipeFile" accept="application/json,.json" hidden>';
  section.appendChild(recipeRow);

  const importBox = document.createElement("div");
  importBox.id = "recipeImportBox";
  importBox.className = "recipe-import-box";
  importBox.hidden = true;
  importBox.innerHTML =
    '<div class="recipe-import-bar">' +
      '<button type="button" class="btn" id="pickRecipeFileBtn">[ load .json file ]</button>' +
      '<button type="button" class="btn" id="applyRecipeBtn" title="Reset to defaults first, then apply recipe">[ restore experiment ]</button>' +
      '<button type="button" class="btn" id="patchRecipeBtn" title="Merge recipe overrides into current state">[ apply patch ]</button>' +
      '<button type="button" class="btn" id="closeRecipeBoxBtn">[ close ]</button>' +
    '</div>' +
    '<textarea id="recipeJsonText" class="recipe-json-text" rows="4" spellcheck="false" aria-label="Paste Recipe JSON" placeholder="Paste fractals.desync.us recipe JSON here..."></textarea>' +
    '<div id="recipeStatus" class="recipe-status" role="status" aria-live="polite"></div>';
  section.appendChild(importBox);

  const relBox = document.createElement("div");
  relBox.id = "reliabilityBadge";
  relBox.className = "reliability-badge reliability-nominal";
  relBox.setAttribute("role", "status");
  relBox.setAttribute("aria-live", "polite");
  relBox.textContent = "Reliability: NOMINAL";
  section.appendChild(relBox);

  const warnBox = document.createElement("div");
  warnBox.id = "paramWarn";
  warnBox.className = "param-warn";
  warnBox.hidden = true;
  warnBox.setAttribute("role", "status");
  warnBox.setAttribute("aria-live", "polite");
  section.appendChild(warnBox);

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
  const cmpBtn = document.createElement("button");
  cmpBtn.type = "button";
  cmpBtn.id = "compareModeBtn";
  cmpBtn.className = "btn";
  cmpBtn.textContent = "[ compare ]";
  cmpBtn.title = "Toggle Snapshot A (frozen 2D) / Live B (WebGL2) comparison";
  cmpBtn.setAttribute("aria-pressed", "false");
  hudRow.appendChild(cmpBtn);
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

function updateReliability(host, slug) {
  const badge = host.querySelector("#reliabilityBadge");
  if (!badge) return;
  const inputs = readMath();
  if (slug === "delay-differential-silk-attractor") {
    // Escape is a runtime observation. Keep it out of hashes and recipes.
    const banner = host.querySelector("#escapeBanner");
    inputs.escaped = !!banner && !banner.hidden;
  }
  const report = assessParameterReliability(slug, inputs);
  badge.textContent = "Reliability: " + report.summary;
  badge.className = "reliability-badge reliability-" + report.status;
  badge.title = report.warnings.length ? report.warnings.join(" | ") : "Parameters within well-conditioned range";
}

function showParamWarning(host, text) {
  const el = host.querySelector("#paramWarn");
  if (!el) return;
  if (!text) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.hidden = false;
  el.textContent = text;
}

// Inline readout edits share the paired numeric box, so both apply the same
// parsing, bounds and rejection rules (for example Entry 18 accepts only the
// primes 2, 3 and 5, never the slider index).
export function commitPairedNumericText(host, key, text) {
  const num = host.querySelector('input.num-input[data-num-for="' + key + '"]');
  if (!num) return false;
  num.value = String(text);
  num.dispatchEvent(new Event("input", { bubbles: true }));
  num.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

export function pairedNumericText(host, key) {
  const num = host.querySelector('input.num-input[data-num-for="' + key + '"]');
  return num ? String(num.value) : null;
}

function pairNumericInputs(host, slug, on) {
  const sliders = host.querySelectorAll('.slider-row input[type="range"]');
  const pairs = [];

  sliders.forEach((slider) => {
    const row = slider.closest(".slider-row");
    if (!row || row.querySelector("input.num-input")) return;
    const key = slider.getAttribute("data-range") || slider.id || "";
    const bounds = numericBoundsForSlider(slug, key, slider);
    const field = stateField(key);
    const integerOnly = !!field && (field.type === "int" || field.type === "enum");
    if (field && !isTropicalPrimeSlider(slug, key, slider)) {
      if (field.min != null && Number.isFinite(field.min)) bounds.min = Math.min(bounds.min, field.min);
      if (field.max != null && Number.isFinite(field.max)) bounds.max = Math.max(bounds.max, field.max);
    }
    const unit = unitForParam(key);

    const wrap = document.createElement("span");
    wrap.className = "num-input-wrap";

    const num = document.createElement("input");
    num.type = "number";
    num.className = "num-input";
    num.inputMode = "decimal";
    num.min = String(bounds.min);
    num.max = String(bounds.max);
    num.step = integerOnly || isTropicalPrimeSlider(slug, key, slider) ? "1" : "any";
    num.setAttribute("data-num-for", key);
    const lbl = row.querySelector("label");
    const lblText = lbl ? lbl.textContent.trim() : key;
    num.setAttribute("aria-label", lblText + " numeric value" + (unit ? " (" + unit + ")" : ""));
    num.value = formatNumInput(sliderToNumericValue(slug, key, slider), bounds.step);
    wrap.appendChild(num);

    if (unit) {
      const u = document.createElement("span");
      u.className = "param-unit";
      u.textContent = unit;
      wrap.appendChild(u);
    }

    const valSpan = row.querySelector(".val");
    if (valSpan && valSpan.nextSibling) row.insertBefore(wrap, valSpan.nextSibling);
    else row.insertBefore(wrap, slider);

    const readLiveValue = () => {
      const hs = getActiveHashState();
      const st = hs && hs.getState ? hs.getState() : null;
      if (isTropicalPrimeSlider(slug, key, slider)) {
        const idx = st && typeof st[key] === "number" ? st[key] : parseFloat(slider.value);
        return TROPICAL_PRIMES[clampVal(Math.round(idx), 0, TROPICAL_PRIMES.length - 1)] || 3;
      }
      if (st && typeof st[key] === "number" && Number.isFinite(st[key])) {
        return st[key];
      }
      return sliderToNumericValue(slug, key, slider);
    };

    let dirty = false;
    let shown = num.value;
    // State when this edit began. Each entry is judged against it, so typing,
    // pasting and programmatic entry of one final text agree.
    let origin = null;
    let writing = false;

    const beginEdit = () => {
      if (origin) return;
      cancelGlide();
      origin = { state: readMath(), value: readLiveValue(), touched: null };
    };

    // Undo what an earlier keystroke of this edit applied.
    const rollback = () => {
      if (!origin || !origin.touched) return;
      const now = readMath();
      const back = {};
      let changed = false;
      for (const k of Object.keys(origin.touched)) {
        if (!Object.is(now[k], origin.state[k])) { back[k] = origin.state[k]; changed = true; }
      }
      origin.touched = null;
      writing = true;
      try {
        const hs = getActiveHashState();
        if (changed && Object.keys(back).length === 1 && key in back) {
          applyValue(origin.value);
          delete back[key];
          changed = !Object.is(readMath()[key], origin.state[key]);
          if (changed) back[key] = origin.state[key];
        }
        if (changed && hs && hs.applyLive) {
          hs.applyLive(back);
          if (hs.schedule) hs.schedule();
        }
        if (readLiveValue() !== origin.value) applyValue(origin.value);
      } finally {
        writing = false;
      }
      updateReliability(host, slug);
    };

    const paint = (v) => {
      num.value = formatNumInput(v);
      shown = num.value;
    };

    const syncFromSlider = () => {
      if (writing) return;
      if (dirty && document.activeElement === num) return;
      num.setCustomValidity("");
      dirty = false;
      paint(readLiveValue());
    };

    // Write the validated value to canonical state, then project it onto the
    // slider. The slider event runs viewer-specific handlers first.
    const applyValue = (nextVal) => {
      const hs = getActiveHashState();
      if (field && hs && hs.getState && readLiveValue() === nextVal) return;
      // Dispatch through the viewer's own handler while the slider briefly
      // holds the exact value instead of its snapped grid position.
      const prevStep = slider.getAttribute("step");
      const prevMin = slider.getAttribute("min");
      const prevMax = slider.getAttribute("max");
      const sv = numericToSliderValue(slug, key, nextVal, slider);
      const linear = !isLogZoomSlider(slug, key, slider) && !isTropicalPrimeSlider(slug, key, slider);
      slider.step = "any";
      if (linear) {
        if (nextVal < parseFloat(slider.min)) slider.min = String(nextVal);
        if (nextVal > parseFloat(slider.max)) slider.max = String(nextVal);
      }
      slider.value = String(linear ? nextVal : sv);
      // Range inputs can round their value; hand the exact number to the handler.
      const exact = linear && parseFloat(slider.value) !== nextVal;
      if (exact) Object.defineProperty(slider, "value", { configurable: true, get: () => String(nextVal), set: () => {} });
      if (hs && isLogZoomSlider(slug, key, slider)) hs.exact = { key, value: nextVal };
      try {
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        slider.dispatchEvent(new Event("change", { bubbles: true }));
      } finally {
        if (hs) hs.exact = null;
        if (exact) { delete slider.value; slider.value = String(nextVal); }
        if (prevStep == null) slider.removeAttribute("step"); else slider.step = prevStep;
        if (linear && prevMin != null) slider.min = prevMin;
        if (linear && prevMax != null && parseFloat(slider.max) === nextVal) slider.max = prevMax;
      }
      if (field && hs && hs.applyLive) {
        const st = hs.getState();
        const target = isTropicalPrimeSlider(slug, key, slider) ? TROPICAL_PRIMES.indexOf(nextVal) : nextVal;
        if (st[key] !== target) {
          const patch = {};
          patch[key] = target;
          hs.applyLive(patch);
          if (hs.schedule) hs.schedule();
        }
      }
    };

    const writeCanonical = (nextVal) => {
      const before = readMath();
      writing = true;
      try { applyValue(nextVal); } finally { writing = false; }
      if (origin) {
        const after = readMath();
        origin.touched = origin.touched || {};
        for (const k of Object.keys(after)) if (!Object.is(before[k], after[k])) origin.touched[k] = true;
      }
    };

    const commitNumeric = (clampAndNotify) => {
      if (!dirty) { if (clampAndNotify) origin = null; return; }
      cancelGlide();
      beginEdit();
      // Final commit of the value already applied is a no-op.
      if (clampAndNotify && origin.touched && Object.keys(origin.touched).length === 1 && key in origin.touched
          && num.value !== "" && Number(num.value) === readLiveValue()) {
        showParamWarning(host, "");
        dirty = false;
        origin = null;
        paint(readLiveValue());
        return;
      }
      rollback();
      try {
        judgeNumeric(clampAndNotify);
      } finally {
        if (clampAndNotify) origin = null;
      }
    };

    const judgeNumeric = (clampAndNotify) => {
      const raw = String(num.value || "").trim();
      if (!raw || !Number.isFinite(Number(raw))) showParamWarning(host, "");
      if (!raw) {
        num.setCustomValidity("");
        if (clampAndNotify) {
          num.setCustomValidity("");
          dirty = false;
          paint(readLiveValue());
        }
        return;
      }
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        num.setCustomValidity(lblText + ": enter a finite number");
        if (clampAndNotify) {
          showParamWarning(host, lblText + ": enter a finite number");
          num.setCustomValidity("");
          dirty = false;
          paint(readLiveValue());
        }
        return;
      }
      if (isTropicalPrimeSlider(slug, key, slider)) {
        if (!Number.isInteger(parsed) || TROPICAL_PRIMES.indexOf(parsed) < 0) {
          const currentPrime = readLiveValue();
          num.setCustomValidity("Prime p must be 2, 3, or 5");
          showParamWarning(host, "Prime p must be 2, 3, or 5 (got " + raw + "; kept p=" + currentPrime + ")");
          if (clampAndNotify) {
            dirty = false;
            paint(currentPrime);
            num.setCustomValidity("");
          }
          return;
        }
        num.setCustomValidity("");
        writeCanonical(parsed);
        showParamWarning(host, "");
        if (clampAndNotify) { dirty = false; paint(readLiveValue()); }
        updateReliability(host, slug);
        return;
      }
      if (integerOnly && !Number.isInteger(parsed)) {
        const msg = lblText + ": enter a whole number (got " + raw + ")";
        num.setCustomValidity(msg);
        showParamWarning(host, msg);
        if (clampAndNotify) {
          num.setCustomValidity("");
          dirty = false;
          paint(readLiveValue());
        }
        return;
      }
      num.setCustomValidity("");
      let nextVal = parsed;
      let warning = "";
      let hi = bounds.max;
      if (integerOnly && slug === "fri-polynomial-folding" && key === "foldFocus") hi = parseFloat(slider.max);
      if (parsed < bounds.min || parsed > hi) {
        nextVal = clampVal(parsed, bounds.min, hi);
        warning = lblText + " clamped from " + parsed + " to [" + bounds.min + ", " + hi + "]";
        // Wait for blur or Enter so intermediate keystrokes do not jump to a bound.
        if (!clampAndNotify) {
          showParamWarning(host, warning);
          return;
        }
      }
      writeCanonical(nextVal);
      showParamWarning(host, warning);
      if (clampAndNotify) {
        dirty = false;
        paint(readLiveValue());
      }
      updateReliability(host, slug);
    };

    on(slider, "input", () => {
      if (writing) { updateReliability(host, slug); return; }
      syncFromSlider();
      showParamWarning(host, "");
      updateReliability(host, slug);
    });
    on(slider, "change", () => {
      syncFromSlider();
      updateReliability(host, slug);
    });
    on(num, "beforeinput", () => { beginEdit(); });
    on(num, "input", () => {
      dirty = true;
      commitNumeric(false);
    });
    on(num, "change", () => {
      if (!dirty && num.value !== shown) dirty = true;
      commitNumeric(true);
    });
    on(num, "blur", () => {
      if (dirty || num.value !== shown) {
        dirty = true;
        commitNumeric(true);
      } else {
        origin = null;
        syncFromSlider();
      }
    });
    on(num, "keydown", (e) => {
      if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete") beginEdit();
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const typed = Number(num.value);
        const base = num.value !== "" && Number.isFinite(typed) ? typed : readLiveValue();
        const dir = e.key === "ArrowUp" ? 1 : -1;
        let nextVal;
        if (isTropicalPrimeSlider(slug, key, slider)) {
          const i = TROPICAL_PRIMES.indexOf(base);
          nextVal = TROPICAL_PRIMES[clampVal((i < 0 ? 1 : i) + dir, 0, TROPICAL_PRIMES.length - 1)];
        } else if (integerOnly) {
          nextVal = clampVal(Math.round(base) + dir, bounds.min, bounds.max);
        } else {
          nextVal = clampVal(Number((base + dir * bounds.step).toPrecision(12)), bounds.min, bounds.max);
        }
        beginEdit();
        num.value = formatNumInput(nextVal);
        dirty = true;
        commitNumeric(false);
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        commitNumeric(true);
        num.blur();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        rollback();
        origin = null;
        showParamWarning(host, "");
        dirty = false;
        num.setCustomValidity("");
        paint(readLiveValue());
        num.blur();
      }
    });

    pairs.push({ slider, num, syncFromSlider });
  });

  const syncAll = () => {
    for (let i = 0; i < pairs.length; i++) pairs[i].syncFromSlider();
    updateReliability(host, slug);
  };

  // Any newer user action on the viewer wins over a pending snapshot glide.
  // Capture phase runs before the viewer's own handler changes state.
  const interruptGlide = (e) => {
    if (!glideRaf) return;
    const t = e && e.target ? e.target : null;
    if (t && t.closest && t.closest("#snapshotSeg") && e.type !== "keydown") return;
    if (e.type === "keydown" && ["Shift", "Control", "Alt", "Meta", "Tab", "CapsLock"].indexOf(e.key) >= 0) return;
    if (e.type === "keydown" && t && t.closest && t.closest("#snapshotSeg") && (e.key === "Enter" || e.key === " ")) return;
    cancelGlide();
  };
  on(host, "click", interruptGlide, true);
  on(host, "input", interruptGlide, true);
  on(host, "change", interruptGlide, true);
  on(host, "pointerdown", interruptGlide, true);
  on(host, "wheel", interruptGlide, true);
  on(window, "keydown", interruptGlide, true);
  on(window, "fractals-live-apply", syncAll);
  on(window, "fractals-sync-ui", syncAll);
  const activeHash = getActiveHashState();
  if (activeHash) activeHash.onChange = syncAll;
  on(window, "hashchange", () => { cancelGlide(); setTimeout(syncAll, 0); });
  setTimeout(syncAll, 0);
  return syncAll;
}

function buildFieldSpecs(host, slug) {
  const hs = getActiveHashState();
  const specs = {};
  const fields = (hs && hs.fields) ? hs.fields : [];
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    const slider = host ? (host.querySelector('[data-range="' + f.key + '"]') || host.querySelector("#" + f.key)) : null;
    const isInt = f.type === "int" || f.type === "enum";
    let min = null;
    let max = null;
    if (f.min != null && Number.isFinite(f.min)) min = f.min;
    if (f.max != null && Number.isFinite(f.max)) max = f.max;
    if (slider && slider.type === "range") {
      if (isTropicalPrimeSlider(slug, f.key, slider)) {
        min = 0;
        max = TROPICAL_PRIMES.length - 1;
      } else if (min == null || max == null) {
        const b = numericBoundsForSlider(slug, f.key, slider);
        if (min == null) min = b.min;
        if (max == null) max = b.max;
      }
    }
    specs[f.key] = { type: f.type || "float", integer: isInt, min: min, max: max };
  }
  return Object.keys(specs).length ? specs : null;
}

function applyImportedRecipe(host, slug, rawText, syncAll, mode = "restore") {
  const status = host.querySelector("#recipeStatus");
  if (typeof rawText === "string" && utf8ByteLength(rawText) > MAX_RECIPE_BYTES) {
    const tooBig = "Recipe JSON exceeds " + MAX_RECIPE_BYTES + " bytes";
    if (status) {
      status.textContent = "Error: " + tooBig;
      status.className = "recipe-status is-error";
    }
    return { ok: false, error: tooBig };
  }
  if (currentSlug() !== slug) {
    return { ok: false, error: "Active instrument changed before recipe could be applied" };
  }
  const fieldSpecs = buildFieldSpecs(host, slug);
  const parsed = parseRecipeJson(rawText, { expectedSlug: slug, fieldSpecs: fieldSpecs });
  if (!parsed.ok) {
    if (status) {
      status.textContent = "Error: " + parsed.error;
      status.className = "recipe-status is-error";
    }
    return { ok: false, error: parsed.error };
  }
  const hs = getActiveHashState();
  const params = parsed.recipe.params || {};
  const defaults = defaultState();
  const current = readMath();
  const dest = applyRecipeToState(defaults, current, params, mode);
  if (mode !== "patch" && parsed.viewerSeed != null && "seed" in dest) dest.seed = parsed.viewerSeed;
  // The receiving device's reduced-motion preference wins over a playing recipe.
  if (prefersReducedMotion() && "anim" in dest && (mode !== "patch" || "anim" in params)) dest.anim = false;
  const comboError = checkRecipeCombination(slug, params, dest);
  if (comboError) {
    if (status) {
      status.textContent = "Error: " + comboError;
      status.className = "recipe-status is-error";
    }
    return { ok: false, error: comboError };
  }
  if (hs && typeof hs.applyLive === "function") {
    cancelGlide();
    if (hs.setClock && (mode !== "patch" || parsed.recipe.clock != null)) hs.setClock(parsed.recipe.clock || 0);
    hs.applyLive(dest);
    if (hs.flush) hs.flush();
    try { window.dispatchEvent(new Event("fractals-live-apply")); } catch (_) {}
  } else {
    Object.keys(dest).forEach((k) => {
      const slider = host.querySelector('[data-range="' + k + '"]') || host.querySelector("#" + k);
      if (slider && typeof dest[k] === "number") {
        slider.value = String(numericToSliderValue(slug, k, dest[k], slider));
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        slider.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
  }
  if (syncAll) syncAll();
  if (status) {
    const warn = parsed.warnings.length ? " (" + parsed.warnings[0] + ")" : "";
    const verb = mode === "patch" ? "Patched" : "Restored";
    status.textContent = verb + " recipe for " + slug + warn;
    status.className = "recipe-status is-ok";
  }
  return { ok: true, mode: mode, recipe: parsed.recipe, state: readMath() };
}

export function mountViewerTools(host, opts) {
  if (!host) return;
  const signal = opts && opts.signal;
  const slug = currentSlug();
  injectHeader(host);
  injectPanel(host);
  injectHud(host);
  const on = (target, type, fn, capture) => {
    if (!target) return;
    const opts = signal ? (capture ? { signal, capture: true } : { signal }) : (capture ? { capture: true } : undefined);
    target.addEventListener(type, fn, opts);
  };
  const sel = host.querySelector("#entrySwitch");
  on(sel, "change", () => { if (sel) jumpToSlug(sel.value); });
  const shots = snapshotsFor(slug);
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
  on(host.querySelector("#resetSnapBtn"), "click", () => {
    const d = defaultState();
    if (prefersReducedMotion() && host.dataset.reducedMotion === "1" && d.anim === false && typeof d.speed === "number") d.speed = 0;
    glideToState(d);
  });
  on(host.querySelector("#perfHudBtn"), "click", () => { togglePerfHud(host); });

  const syncAll = pairNumericInputs(host, slug, on);
  const escapeBanner = host.querySelector("#escapeBanner");
  if (escapeBanner && signal) {
    // Sampling may stop after the last input event.
    const observer = new MutationObserver(() => updateReliability(host, slug));
    observer.observe(escapeBanner, { attributes: true, attributeFilter: ["hidden"] });
    signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  }
  mountCompareMode(host, {
    slug,
    signal,
    readMath,
    applyState: (st) => {
      applyStateNow(st);
      if (syncAll) syncAll();
    },
  });

  // Collapsible [ experiment ] drawer (P1c): independent of viewer state and
  // Compare A/B snapshot; disposes its worker on navigation abort / pagehide.
  mountExperimentDrawer(host, { slug, signal, assetVersion: "v" + ASSET_V });

  // Warm build-meta cache in background (zero storage)
  fetchBuildMetaOnce();

  function buildCurrentRecipe(metaOverride) {
    const hs = getActiveHashState();
    if (hs && hs.flush) hs.flush();
    const state = readMath();
    for (const f of (hs && hs.fields) || []) {
      if (f.type === "bool" || f.type === "invbool") state[f.key] = !!state[f.key];
      else if (isPeriodicYaw(f)) state[f.key] = wrapYaw(state[f.key], f.min, f.max);
    }
    const meta = metaOverride || cachedBuildMeta || { assetVersion: ("v" + ASSET_V), commit: null };
    return buildRecipeObject({
      slug: slug,
      state: state,
      params: state,
      clock: hs && hs.pausedClock ? hs.pausedClock() : 0,
      assetVersion: meta.assetVersion || ("v" + ASSET_V),
      commit: meta.commit || null,
      hash: location.hash === "#" ? "" : (location.hash || ""),
    });
  }

  const exportBtn = host.querySelector("#exportRecipeBtn");
  on(exportBtn, "click", async () => {
    const meta = await fetchBuildMetaOnce();
    if (signal && signal.aborted) return;
    if (currentSlug() !== slug) return;
    const recipe = buildCurrentRecipe(meta);
    downloadJson(recipe, slug + "-recipe.json");
  });

  const importBtn = host.querySelector("#importRecipeBtn");
  const importBox = host.querySelector("#recipeImportBox");
  const fileInput = host.querySelector("#importRecipeFile");
  const pickFileBtn = host.querySelector("#pickRecipeFileBtn");
  const applyBtn = host.querySelector("#applyRecipeBtn");
  const patchBtn = host.querySelector("#patchRecipeBtn");
  const closeBoxBtn = host.querySelector("#closeRecipeBoxBtn");
  const jsonText = host.querySelector("#recipeJsonText");

  on(importBtn, "click", () => {
    if (importBox) {
      importBox.hidden = !importBox.hidden;
      if (!importBox.hidden && jsonText) jsonText.focus();
    }
  });
  on(closeBoxBtn, "click", () => { if (importBox) importBox.hidden = true; });
  on(pickFileBtn, "click", () => { if (fileInput) fileInput.click(); });
  on(fileInput, "change", () => {
    const file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) return;
    if (file.size > MAX_RECIPE_BYTES) {
      const status = host.querySelector("#recipeStatus");
      if (status) {
        status.textContent = "Error: Recipe file exceeds " + MAX_RECIPE_BYTES + " bytes";
        status.className = "recipe-status is-error";
      }
      fileInput.value = "";
      return;
    }
    const reader = new FileReader();
    const onAbort = () => {
      try { if (reader.readyState === 1) reader.abort(); } catch (_) {}
    };
    if (signal) {
      if (signal.aborted) return;
      signal.addEventListener("abort", onAbort, { once: true });
    }
    reader.onload = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      if ((signal && signal.aborted) || currentSlug() !== slug) return;
      const txt = String(reader.result || "");
      if (jsonText) jsonText.value = txt;
      applyImportedRecipe(host, slug, txt, syncAll, "restore");
    };
    reader.onerror = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
    };
    reader.onabort = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
    };
    reader.readAsText(file);
    fileInput.value = "";
  });
  on(applyBtn, "click", () => {
    if (jsonText) applyImportedRecipe(host, slug, jsonText.value, syncAll, "restore");
  });
  on(patchBtn, "click", () => {
    if (jsonText) applyImportedRecipe(host, slug, jsonText.value, syncAll, "patch");
  });

  window.fractalsViewerTools = {
    slug: slug,
    readMath: () => readMath(),
    exportRecipe: async () => buildCurrentRecipe(await fetchBuildMetaOnce()),
    importRecipe: (rawText, mode = "restore") => applyImportedRecipe(host, slug, rawText, syncAll, mode),
  };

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
