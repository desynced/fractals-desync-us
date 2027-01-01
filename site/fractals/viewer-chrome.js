/* Shared academic viewer chrome for fractals.desync.us.
 * Math and scope drawer, numeric slider entry, recipe JSON, CSV sparklines,
 * and embed=1 presentation mode. Plain ASCII. MIT, (c) 2026 Joseph Ball.
 */

import { ASSET_V } from "./a11y.js?v=79";
import { getActiveHashState } from "./hash-state.js?v=79";
import { scopeFor } from "./math-scope.js?v=79";
import { mountGuidedTour } from "./guided-tour.js?v=79";
import { tourPresentationKeys } from "./tour-engine.js?v=79";
import { RECIPE_SCHEMA, RECIPE_SCHEMA_VERSION, buildRecipeObject } from "./recipe.js?v=79";
import { bySlug } from "./registry.js";
import { commitPairedNumericText, pairedNumericText } from "./viewer-tools.js?v=79";
import { CUSTOM_KERNEL_IDS, encodeRecipeToUrlParam } from "./research/custom-runner-core.js";

export { RECIPE_SCHEMA, RECIPE_SCHEMA_VERSION };
export const RECIPE_VERSION = "v" + ASSET_V;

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

const QUANT_SLUGS = {
  "supersingular-isogeny-expander": {
    title: "TV(t) mixing",
    columns: ["t", "TV"],
    sample: () => {
      const api = window.supersingularExpander;
      if (!api) return null;
      return { t: api.step(), TV: api.tv() };
    },
    exportCsv: () => {
      const api = window.supersingularExpander;
      if (!api || !api.csv) return "";
      return api.csv();
    },
    value: (row) => row.TV,
  },
  "hqc-syndrome-decoding": {
    title: "syndrome residual",
    columns: ["iter", "syndrome_weight", "error_residual"],
    sample: () => {
      const api = window.hqcSyndromeDecoding;
      if (!api || !api.telemetry) return null;
      const tel = api.telemetry();
      return { iter: tel.iter, syndrome_weight: tel.sres, error_residual: tel.err };
    },
    value: (row) => row.syndrome_weight,
  },
  "fri-polynomial-folding": {
    title: "FRI oracle-reference discrepancy",
    columns: ["round", "discrepancy", "apex_std"],
    sample: () => {
      const api = window.friPolynomialFolding;
      if (!api || !api.instance) return null;
      const inst = api.instance();
      if (!inst) return null;
      const disc = inst.disc || [];
      let worst = 0;
      for (let r = 0; r < disc.length; r++) {
        const row = disc[r] || [];
        for (let j = 0; j < row.length; j++) if (row[j] > worst) worst = row[j];
      }
      const residuals = inst.residuals || [];
      const last = residuals.length ? residuals[residuals.length - 1] : inst.apexStd;
      return {
        round: inst.R,
        discrepancy: worst,
        apex_std: inst.apexStd,
        series: residuals.length ? residuals : [last],
      };
    },
    exportCsv: () => {
      const api = window.friPolynomialFolding;
      if (!api || !api.csv) return "";
      return api.csv();
    },
    value: (row) => row.discrepancy,
  },
  "genus2-richelot-humbert": {
    title: "H_1 walk mass",
    columns: ["t", "H1_mass", "mass_sum"],
    sample: () => {
      const api = window.genus2RichelotHumbert;
      if (!api) return null;
      return { t: api.step(), H1_mass: api.splitMass(), mass_sum: api.mass() };
    },
    value: (row) => row.H1_mass,
  },
  "multivariate-quadric-trapdoor": {
    title: "Oil residual metrics",
    columns: ["twist", "whip", "M_OO_secret", "M_OO_public", "U_Mpub_U", "P_oil"],
    sample: () => {
      const api = window.uovMayoQuadric;
      if (!api || !api.telemetry) return null;
      const tel = api.telemetry();
      const st = api.state || {};
      return {
        twist: st.twist,
        whip: st.whip,
        M_OO_secret: tel.secretMOO,
        M_OO_public: tel.publicMOO,
        U_Mpub_U: tel.hiddenMOO,
        P_oil: tel.oilResidual,
      };
    },
    exportCsv: () => {
      const api = window.uovMayoQuadric;
      if (api && api.csv) return api.csv();
      return "";
    },
    value: (row) => row.P_oil,
  },
};

function currentSlug() {
  const path = (location.pathname || "").replace(/\/+$/, "");
  const leaf = path.split("/").pop() || "";
  return leaf.replace(/\.html$/i, "");
}

export function isEmbedMode() {
  try {
    return new URLSearchParams(location.search).get("embed") === "1";
  } catch (_) {
    return false;
  }
}

export function applyEmbedMode() {
  const on = isEmbedMode();
  document.documentElement.classList.toggle("embed-mode", on);
  document.body.classList.toggle("embed-mode", on);
  return on;
}

function clamp(v, lo, hi) {
  if (lo != null && v < lo) v = lo;
  if (hi != null && v > hi) v = hi;
  return v;
}

function parseTypedNumber(raw) {
  if (raw == null) return NaN;
  let s = String(raw).trim();
  if (!s) return NaN;
  s = s.replace(/%/g, "").replace(/x$/i, "").trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function parseDisplayed(text) {
  return parseTypedNumber(String(text || "").replace(/x$/i, "").replace(/%/g, ""));
}

function sliderFor(host, key) {
  return host.querySelector('[data-range="' + key + '"]') || host.querySelector("#" + key);
}

function logZoomBounds(slug, slider) {
  if (!slider) return null;
  const min = parseFloat(slider.min);
  const max = parseFloat(slider.max);
  if (!(min === 0 && max === 1)) return null;
  return ZOOM_BOUNDS[slug] || null;
}

function displayToSlider(slug, key, typed, slider) {
  const sMin = parseFloat(slider.min);
  const sMax = parseFloat(slider.max);
  if (key === "zoom") {
    const zb = logZoomBounds(slug, slider);
    if (zb) {
      const z = clamp(typed, zb[0], zb[1]);
      const t = (Math.log(z) - Math.log(zb[0])) / (Math.log(zb[1]) - Math.log(zb[0]));
      return clamp(t, sMin, sMax);
    }
  }
  return clamp(typed, sMin, sMax);
}

function shaderBounds(slug, key, slider) {
  if (key === "zoom") {
    const zb = logZoomBounds(slug, slider);
    if (zb) return zb;
  }
  return [parseFloat(slider.min), parseFloat(slider.max)];
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "0";
  ta.style.left = "0";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (_) {}
  ta.remove();
  return ok;
}

async function copyText(text) {
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext !== false) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch (_) { ok = false; }
  if (!ok) ok = fallbackCopy(text);
  return ok;
}

function flashButton(btn, ok, idle, done) {
  if (!btn) return;
  btn.textContent = ok ? done : "[ copy failed ]";
  btn.classList.add("copied");
  clearTimeout(btn._copiedTimer);
  btn._copiedTimer = setTimeout(() => {
    btn.textContent = idle;
    btn.classList.remove("copied");
  }, 1500);
}

export function buildRecipe(slug) {
  const hs = getActiveHashState();
  if (hs && hs.flush) hs.flush();
  const hash = location.hash === "#" ? "" : (location.hash || "");
  const raw = hs && hs.snapshot ? hs.snapshot() : {};
  const state = {};
  const blocked = {};
  const keys = tourPresentationKeys();
  for (let i = 0; i < keys.length; i++) blocked[keys[i]] = 1;
  // A declared viewer field (for example phase) is part of the recipe even
  // when it shares a name with tour metadata.
  const declared = (hs && hs.fields) || [];
  for (let i = 0; i < declared.length; i++) delete blocked[declared[i].key];
  // The visualization mode lives in the link only; recipes do not carry it.
  blocked.vm = 1;
  Object.keys(raw).forEach((k) => {
    if (!blocked[k]) state[k] = raw[k];
  });
  return buildRecipeObject({
    slug: slug || currentSlug(),
    state: state,
    params: state,
    clock: hs && hs.pausedClock ? hs.pausedClock() : 0,
    hash: hash,
    assetVersion: RECIPE_VERSION,
  });
}

function mountMathScope(host, slug, signal) {
  const data = scopeFor(slug);
  if (!data) return;
  let btn = host.querySelector("#mathScopeBtn");
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = "mathScopeBtn";
    btn.className = "math-scope-btn";
    btn.textContent = "[ math & scope ]";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", "mathScopeDrawer");
    host.appendChild(btn);
  }
  let drawer = host.querySelector("#mathScopeDrawer");
  if (!drawer) {
    drawer = document.createElement("aside");
    drawer.id = "mathScopeDrawer";
    drawer.className = "math-scope-drawer";
    drawer.hidden = true;
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-label", "Math and scope");
    host.appendChild(drawer);
  }
  const badges = (data.badges || []).map((b) => '<span class="scope-badge">' + b + "</span>").join("");
  const eqs = (data.equations || []).map((e) => "<li>" + e + "</li>").join("");
  const maths = (data.mathml || []).map((m) => '<div class="math-ml">' + m + "</div>").join("");
  const deriv = (data.derivation || []).map((d) => "<li>" + d + "</li>").join("");
  const cites = (data.citations || []).map((c) => "<li>" + c + "</li>").join("");
  drawer.innerHTML =
    '<div class="math-scope-head">' +
      "<strong>[ math & scope ]</strong>" +
      '<button type="button" class="math-scope-x" id="mathScopeClose" aria-label="Close math and scope">x</button>' +
    "</div>" +
    '<p class="math-scope-kicker">' + data.index + " / " + data.title + "</p>" +
    '<div class="scope-badges">' + badges + "</div>" +
    "<h3>Equations computed</h3>" +
    '<div class="math-ml-block">' + maths + "</div>" +
    '<p class="math-scope-copyrow"><button type="button" class="btn" id="copyLatexBtn">[ copy LaTeX ]</button></p>' +
    "<ul>" + eqs + "</ul>" +
    "<h3>Algebraic derivation</h3>" +
    "<ol class=\"math-deriv\">" + deriv + "</ol>" +
    "<h3>Exact identity vs finite-precision evaluation</h3>" +
    "<p>" + (data.exactNote || "") + "</p>" +
    "<p>" + (data.numericNote || "") + "</p>" +
    "<h3>Exact vs schematic</h3>" +
    "<p>" + data.disclosure + "</p>" +
    "<h3>Primary references</h3>" +
    "<ul>" + cites + "</ul>" +
    "<p class=\"math-scope-license\">Educational prose in this drawer is licensed CC BY 4.0. See LICENSE-CONTENT. Viewer code is MIT. See LICENSE.</p>" +
    "<p class=\"math-scope-report\"><a href=\"https://github.com/desynced/fractals-desync-us/issues/new?template=mathematical-issue.yml&amp;title=" +
    encodeURIComponent("Mathematical issue: " + data.index + " " + data.title) +
    "&amp;entry=" + encodeURIComponent(data.index + " " + data.title) +
    "\">[ report mathematical issue ]</a></p>";

  const setOpen = (open) => {
    drawer.hidden = !open;
    btn.setAttribute("aria-expanded", String(!!open));
    btn.classList.toggle("active", !!open);
  };
  const on = (target, type, fn) => {
    if (!target) return;
    target.addEventListener(type, fn, signal ? { signal } : undefined);
  };
  on(btn, "click", () => setOpen(drawer.hidden));
  on(drawer.querySelector("#mathScopeClose"), "click", () => setOpen(false));
  const latexBtn = drawer.querySelector("#copyLatexBtn");
  on(latexBtn, "click", async () => {
    const ok = await copyText(data.latex || (data.equations || []).join("\n"));
    flashButton(latexBtn, ok, "[ copy LaTeX ]", "[ copied LaTeX ]");
  });
}

function mountNumericEntry(host, slug, signal) {
  const on = (target, type, fn, o) => {
    if (!target) return;
    target.addEventListener(type, fn, signal ? Object.assign({ signal }, o || {}) : o);
  };
  host.querySelectorAll("[data-val]").forEach((el) => {
    el.classList.add("val-edit");
    el.setAttribute("title", "Click to type a numeric value");
    el.setAttribute("tabindex", "0");
  });

  let editing = null;
  let skipBlur = false;

  function restore(el, text) {
    if (!el) return;
    el.classList.remove("editing");
    el.textContent = text;
  }

  function cancel() {
    if (!editing) return;
    skipBlur = true;
    restore(editing.el, editing.prev);
    editing = null;
  }

  function commit() {
    if (!editing) return;
    const { el, key, slider, prev } = editing;
    const input = el.querySelector("input.val-input");
    const rawText = input ? String(input.value) : "";
    const typed = parseTypedNumber(rawText);
    editing = null;
    skipBlur = true;
    if (!Number.isFinite(typed) || !slider) {
      restore(el, prev);
      return;
    }
    // Route through the paired numeric box so the typed text is judged in the
    // units the readout shows (prime p, zoom factor, plain numbers).
    if (commitPairedNumericText(host, key, rawText.trim().replace(/x$/i, "").trim())) {
      el.classList.remove("editing");
      // When the value did not change, the viewer does not repaint the
      // readout, so drop the inline input and put the label back.
      const left = el.querySelector("input.val-input");
      if (left) restore(el, prev);
      return;
    }
    const bounds = shaderBounds(slug, key, slider);
    const clamped = clamp(typed, bounds[0], bounds[1]);
    const nextSlider = displayToSlider(slug, key, clamped, slider);
    slider.value = String(nextSlider);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    slider.dispatchEvent(new Event("change", { bubbles: true }));
    el.classList.remove("editing");
  }

  function begin(el) {
    if (!el || el.classList.contains("editing")) return;
    const key = el.getAttribute("data-val");
    const slider = sliderFor(host, key);
    if (!slider) return;
    cancel();
    const prev = el.textContent;
    const paired = pairedNumericText(host, key);
    const shown = paired != null && paired !== "" && Number.isFinite(Number(paired)) ? Number(paired) : parseDisplayed(prev);
    el.classList.add("editing");
    el.textContent = "";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "val-input";
    input.inputMode = "decimal";
    input.setAttribute("aria-label", "Numeric value for " + key);
    input.value = Number.isFinite(shown) ? String(shown) : "";
    el.appendChild(input);
    editing = { el, key, slider, prev, input };
    skipBlur = false;
    input.focus();
    input.select();
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        commit();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    });
    input.addEventListener("blur", () => {
      if (skipBlur) { skipBlur = false; return; }
      if (editing && editing.input === input) commit();
    });
  }

  on(host, "click", (e) => {
    const el = e.target.closest("[data-val]");
    if (!el || !host.contains(el)) return;
    if (e.target.classList.contains("val-input")) return;
    e.preventDefault();
    begin(el);
  });
  on(host, "keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const el = e.target.closest("[data-val]");
    if (!el || el.classList.contains("editing")) return;
    e.preventDefault();
    begin(el);
  });

  window.fractalsNumericEdit = {
    active: () => !!editing,
    cancel,
  };
  if (signal) {
    signal.addEventListener("abort", () => {
      cancel();
      if (window.fractalsNumericEdit) window.fractalsNumericEdit = null;
    });
  }
}

/* v2.1.0: close the loop between each viewer and the Custom Recipe Runner
 * (/research#customRunnerSection) and the Failure Atlas (/findings). */
function mountRunnerAndAtlasLinks(host, slug) {
  const entry = bySlug(slug || currentSlug());
  if (!entry || !entry.index) return;
  const anchor = host.querySelector("#recipeBtn") || host.querySelector("#linkBtn") || host.querySelector("#shareBtn") || host.querySelector(".copy-link");
  if (!anchor || host.querySelector("#customRunnerLink")) return;
  const kernel = "entry-" + entry.index;
  if (!CUSTOM_KERNEL_IDS.includes(kernel)) return;
  let href = "/research#customRunnerSection&recipe=";
  try {
    href += encodeURIComponent(encodeRecipeToUrlParam({ kernel: kernel }));
  } catch (_) {
    href = "/research#customRunnerSection";
  }
  const runner = document.createElement("a");
  runner.id = "customRunnerLink";
  runner.className = "btn viewer-loop-link";
  runner.href = href;
  runner.textContent = "[ Open in Custom Runner ]";
  runner.setAttribute("aria-label", "Open Entry " + entry.index + " default recipe in the Custom Recipe Runner");
  const atlas = document.createElement("a");
  atlas.id = "failureAtlasLink";
  atlas.className = "btn viewer-loop-link";
  atlas.href = "/findings#DATA-ATLAS-001";
  atlas.textContent = "[ Failure Atlas Entry " + entry.index + " ]";
  atlas.setAttribute("aria-label", "Open the Failure Atlas dataset for Entry " + entry.index);
  anchor.insertAdjacentElement("afterend", runner);
  runner.insertAdjacentElement("afterend", atlas);
}

function mountCopyRecipe(host, slug, signal) {
  const copyBtn = host.querySelector("#copyBtn") || host.querySelector("#linkBtn") || host.querySelector("#shareBtn") || host.querySelector(".copy-link");
  if (!copyBtn) return;
  let btn = host.querySelector("#recipeBtn");
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = "recipeBtn";
    btn.className = copyBtn.className.replace(/\bcopy-link\b/, "").trim() || "btn";
    btn.textContent = "[ copy recipe ]";
    btn.setAttribute("aria-label", "Copy JSON recipe for this view");
    copyBtn.insertAdjacentElement("afterend", btn);
  }
  btn.addEventListener("click", async () => {
    const tools = window.fractalsViewerTools;
    if (!tools || tools.slug !== slug) {
      flashButton(btn, false, "[ copy recipe ]", "");
      return;
    }
    const recipe = await tools.exportRecipe();
    if ((signal && signal.aborted) || tools !== window.fractalsViewerTools || currentSlug() !== slug) return;
    const ok = await copyText(JSON.stringify(recipe, null, 2));
    flashButton(btn, ok, "[ copy recipe ]", "[ copied recipe ]");
  }, signal ? { signal } : undefined);
}

function embedSnippets(slug, currentView) {
  const origin = location.origin || "https://fractals.desync.us";
  const key = slug || currentSlug();
  const hs = getActiveHashState();
  // Encode live controls even if the URL debounce has not fired yet.
  const hash = currentView && hs ? hs.encode() : "";
  const url = origin + "/" + key + "?embed=1" + (hash ? "#" + hash : "");
  const frame = document.createElement("iframe");
  frame.src = url;
  frame.width = "960";
  frame.height = "540";
  frame.title = (bySlug(key) || {}).title || "fractals.desync.us embed";
  frame.loading = "lazy";
  frame.referrerPolicy = "no-referrer";
  const title = 'title="' + frame.title.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
    .replace(/</g, "&lt;").replace(/>/g, "&gt;") + '"';
  const python = "from IPython.display import IFrame\nIFrame(" + JSON.stringify(url) + ", width=960, height=540, extras=[" + JSON.stringify(title) + "])";
  return { iframe: frame.outerHTML, python };
}

function mountCopyEmbed(host, slug, signal) {
  const anchor = host.querySelector("#recipeBtn") || host.querySelector("#copyBtn, #linkBtn, #shareBtn, .copy-link");
  if (!anchor || host.querySelector("#embedCopyBtn")) return;
  const row = document.createElement("div");
  row.className = "embed-output";
  const select = document.createElement("select");
  select.id = "embedFormat";
  select.setAttribute("aria-label", "Embed format and starting view");
  for (const [value, label] of [
    ["iframe-view", "Iframe / this view"], ["python-view", "Jupyter / this view"],
    ["iframe-default", "Iframe / default"], ["python-default", "Jupyter / default"],
  ]) select.add(new Option(label, value));
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "embedCopyBtn";
  btn.className = "btn";
  btn.textContent = "Copy embed";
  row.append(select, btn);
  anchor.insertAdjacentElement("afterend", row);
  const opts = signal ? { signal } : undefined;
  select.addEventListener("change", () => {
    clearTimeout(btn._copiedTimer);
    btn.textContent = "Copy embed";
    btn.classList.remove("copied");
  }, opts);
  btn.addEventListener("click", async () => {
    const [format, scope] = select.value.split("-");
    const snippets = embedSnippets(slug, scope === "view");
    const ok = await copyText(snippets[format]);
    flashButton(btn, ok, "Copy embed", format === "iframe" ? "Iframe copied" : "Jupyter copied");
  }, opts);
}

function csvEscape(v) {
  const s = v == null ? "" : String(v);
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function downloadText(text, name, mime) {
  const blob = new Blob([text], { type: mime || "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function paintSpark(canvas, values) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#0f0";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  if (!values.length) return;
  let lo = values[0], hi = values[0];
  for (let i = 1; i < values.length; i++) {
    if (values[i] < lo) lo = values[i];
    if (values[i] > hi) hi = values[i];
  }
  if (!(hi > lo)) { hi = lo + 1; lo = lo - 1; }
  ctx.beginPath();
  for (let i = 0; i < values.length; i++) {
    const x = values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - 4) + 2;
    const y = h - 3 - ((values[i] - lo) / (hi - lo)) * (h - 6);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = "#9f9";
  ctx.stroke();
}

function mountQuantExport(host, slug, signal) {
  const spec = QUANT_SLUGS[slug];
  if (!spec) return;
  const panel = host.querySelector("#panel") || host.querySelector(".panel");
  let box = host.querySelector("#quantHud");
  if (!box) {
    box = document.createElement("div");
    box.id = "quantHud";
    box.className = "quant-hud";
    box.innerHTML =
      '<div class="quant-head"><span>' + spec.title + '</span>' +
      '<button type="button" class="btn" id="csvBtn">[ csv ]</button></div>' +
      '<canvas id="sparkCanvas" class="spark-canvas" width="168" height="36" aria-label="Live mini sparkline"></canvas>';
    if (panel) {
      const body = panel.querySelector(".panel-body") || panel;
      body.insertBefore(box, body.firstChild);
    } else {
      host.appendChild(box);
    }
  }
  const canvas = box.querySelector("#sparkCanvas");
  const csvBtn = box.querySelector("#csvBtn");
  const history = [];
  const spark = [];
  let timer = 0;

  function tick() {
    const row = spec.sample();
    if (!row) return;
    history.push(row);
    if (history.length > 240) history.shift();
    if (row.series && row.series.length) {
      spark.length = 0;
      for (let i = 0; i < row.series.length; i++) spark.push(Number(row.series[i]) || 0);
    } else {
      spark.push(Number(spec.value(row)) || 0);
      if (spark.length > 80) spark.shift();
    }
    paintSpark(canvas, spark);
  }

  tick();
  timer = setInterval(tick, 180);
  if (csvBtn) {
    csvBtn.addEventListener("click", () => {
      if (typeof spec.exportCsv === "function") {
        const text = spec.exportCsv();
        if (text) downloadText(text, slug + "-series.csv", "text/csv");
        return;
      }
      tick();
      const cols = spec.columns;
      const lines = [cols.join(",")];
      for (let i = 0; i < history.length; i++) {
        lines.push(cols.map((c) => csvEscape(history[i][c])).join(","));
      }
      downloadText(lines.join("\n") + "\n", slug + "-series.csv", "text/csv");
    }, signal ? { signal } : undefined);
  }
  const stop = () => { if (timer) { clearInterval(timer); timer = 0; } };
  if (signal) signal.addEventListener("abort", stop);
}

function mountEmbedChrome(host, signal) {
  if (!applyEmbedMode()) return;
  host.classList.add("embed-mode");
  let tog = host.querySelector("#embedToggle");
  if (!tog) {
    tog = document.createElement("button");
    tog.type = "button";
    tog.id = "embedToggle";
    tog.className = "embed-toggle";
    tog.textContent = "[ controls ]";
    tog.setAttribute("aria-pressed", "false");
    host.appendChild(tog);
  }
  const setOpen = (open) => {
    document.documentElement.classList.toggle("embed-controls", !!open);
    document.body.classList.toggle("embed-controls", !!open);
    host.classList.toggle("embed-controls", !!open);
    tog.setAttribute("aria-pressed", String(!!open));
    tog.textContent = open ? "[ hide ]" : "[ controls ]";
  };
  setOpen(false);
  tog.addEventListener("click", () => {
    setOpen(!host.classList.contains("embed-controls"));
  }, signal ? { signal } : undefined);
}

export function mountAcademicChrome(host, opts) {
  if (!host) return null;
  const signal = opts && opts.signal;
  const slug = currentSlug();
  applyEmbedMode();
  mountMathScope(host, slug, signal);
  mountNumericEntry(host, slug, signal);
  mountCopyRecipe(host, slug, signal);
  mountRunnerAndAtlasLinks(host, slug);
  mountCopyEmbed(host, slug, signal);
  mountQuantExport(host, slug, signal);
  mountEmbedChrome(host, signal);
  mountGuidedTour(host, { signal: signal, slug: slug });
  return { slug, recipe: () => buildRecipe(slug) };
}

export function numericEditActive() {
  if (window.fractalsNumericEdit && window.fractalsNumericEdit.active && window.fractalsNumericEdit.active()) return true;
  const ae = typeof document !== "undefined" ? document.activeElement : null;
  if (!ae || !ae.tagName) return false;
  if (ae.tagName === "TEXTAREA") return true;
  if (ae.tagName === "INPUT") {
    const t = (ae.type || "").toLowerCase();
    return t === "number" || t === "text";
  }
  return false;
}
