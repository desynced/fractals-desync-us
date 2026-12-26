/* v1.8.0 Custom Recipe Runner UI for /research.
 * Executes custom recipes in a dedicated module Web Worker with hard timeout
 * termination and Cancel. Zero browser storage.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import {
  CUSTOM_KERNELS, DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS, validateCustomRecipe, exportRecipeJson, CUSTOM_ORIGIN,
} from "./custom-runner-core.js";

const WORKER_URL = "/fractals/research/custom-runner-worker.js?v=66";

const $ = (id) => document.getElementById(id);

/* v2.1.0 one-click Safe vs. Broken preset chips, 2-3 per kernel. */
const CUSTOM_PRESETS = Object.freeze({
  "entry-01": [
    { label: "Default Radius (All Bounded)", regime: "safe", params: { radius: 1.1, shift: 0.45 } },
    { label: "Small Radius (Weak Inversion)", regime: "safe", params: { radius: 0.4, shift: 0.45 } },
    { label: "Large Radius, Zero Shift", regime: "broken", params: { radius: 2.5, shift: 0 } },
  ],
  "entry-02": [
    { label: "Low a (All Bounded)", regime: "safe", params: { a: 0.2, b: 0.3 } },
    { label: "Classic a = 1.4", regime: "safe", params: { a: 1.4, b: 0.3 } },
    { label: "High a, b (All Escape)", regime: "broken", params: { a: 2.0, b: 0.8 } },
  ],
  "entry-03": [
    { label: "Classic Scale 2 (Mostly Trapped)", regime: "safe", params: { scale: 2.0, minRadius: 0.5 } },
    { label: "Negative Scale", regime: "safe", params: { scale: -1.5, minRadius: 0.5 } },
    { label: "Scale 4 (All Escape)", regime: "broken", params: { scale: 4, minRadius: 0.1 } },
  ],
  "entry-04": [
    { label: "Classic Probe", regime: "safe", params: { q0: [-0.17, 0.16, 0.41, 0], c: [-0.2, 0.6, 0.2, 0] } },
    { label: "Sharp 2-Cycle", regime: "broken", params: { q0: [-0.5, 1.2071067811865475, 1.345607733249115, 0], c: [2.517766952966369, 2.414213562373095, 0, 0] } },
    { label: "Step-3 Exception (Pure Imag)", regime: "broken", params: { q0: [-0.5, 0.5, 0, 0], c: [-0.5, 0.5, 0.5, 0] } },
  ],
  "entry-05": [
    { label: "Default Depth 10", regime: "safe", params: { depth: 10 } },
    { label: "Deep 32", regime: "safe", params: { depth: 32 } },
    { label: "Lopsided Curvatures, Deep 32", regime: "broken", params: { k1: 10, k2: 0.5, k3: 10, depth: 32 } },
  ],
  "entry-06": [
    { label: "Default Height 0.6", regime: "safe", params: { height: 0.6 } },
    { label: "Low Height 0.1 (More Folds)", regime: "broken", params: { height: 0.1 } },
    { label: "High Height 4 (No Folds)", regime: "safe", params: { height: 4 } },
  ],
  "entry-07": [
    { label: "Low Skew (Both Pass)", regime: "safe", params: { skew: 0, sigma: 0.1, samples: 256 } },
    { label: "High Skew (Rounding Fails, Babai Passes)", regime: "broken", params: { skew: 6, sigma: 0.3, samples: 256 } },
    { label: "High Noise (Both Fail)", regime: "broken", params: { skew: 6, sigma: 1, samples: 256 } },
  ],
  "entry-08": [
    { label: "Default Delay", regime: "safe", params: { beta: 2, gamma: 1, tau: 10 } },
    { label: "Short Delay", regime: "safe", params: { beta: 0.5, gamma: 1, tau: 4 } },
    { label: "Long Delay, Strong Feedback", regime: "broken", params: { beta: 4, gamma: 0.2, tau: 32 } },
  ],
  "entry-09": [
    { label: "Default Walk", regime: "safe", params: { p: 47, steps: 16 } },
    { label: "Small Graph, Short Walk", regime: "safe", params: { p: 11, steps: 4 } },
    { label: "Large Graph, Long Walk", regime: "broken", params: { p: 199, steps: 64 } },
  ],
  "entry-10": [
    { label: "Origin (Invariant Fixed)", regime: "safe", params: { x: 0, y: 0, z: 0 } },
    { label: "Default Trace", regime: "safe", params: { x: 1.2, y: 0.8, z: 0.5 } },
    { label: "Large Coordinates (Drift Grows)", regime: "broken", params: { x: 5, y: 5, z: -5 } },
  ],
  "entry-11": [
    { label: "Weight 1 (100% Recovery)", regime: "safe", params: { errorWeight: 1, samples: 128 } },
    { label: "Weight 2 (Partial Recovery)", regime: "safe", params: { errorWeight: 2, samples: 128 } },
    { label: "Weight 3 (Decoding Cliff)", regime: "broken", params: { errorWeight: 3, samples: 128 } },
  ],
  "entry-12": [
    { label: "No Corruptions (All Consistent)", regime: "safe", params: { corruptions: 0 } },
    { label: "1 Corruption (Checks Fail)", regime: "broken", params: { corruptions: 1 } },
    { label: "8 Corruptions", regime: "broken", params: { corruptions: 8 } },
  ],
  "entry-13": [
    { label: "Delta 0", regime: "safe", params: { delta: 0 } },
    { label: "Default Delta 0.15", regime: "safe", params: { delta: 0.15 } },
    { label: "Large Delta 2", regime: "broken", params: { delta: 2 } },
  ],
  "entry-14": [
    { label: "Default Whip 0.5", regime: "safe", params: { whip: 0.5 } },
    { label: "Whip 0 (Exposed Oil Basis)", regime: "broken", params: { whip: 0 } },
    { label: "Whip 1, Oil Dim 12", regime: "broken", params: { whip: 1, oilDim: 12 } },
  ],
});

function renderPresetChips() {
  const host = $("customPresets");
  if (!host) return;
  host.replaceChildren();
  const kernel = $("customKernel").value;
  const list = CUSTOM_PRESETS[kernel] || [];
  for (const preset of list) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "custom-preset-chip";
    btn.setAttribute("data-regime", preset.regime);
    btn.setAttribute("data-preset", preset.label);
    btn.textContent = preset.label;
    btn.addEventListener("click", () => {
      fillForm({ kernel, params: preset.params, label: preset.label.slice(0, 64) });
      renderPresetChips();
      runRecipe();
    });
    host.appendChild(btn);
  }
}

function kpiValue(v) {
  if (v === null || v === undefined) return "-";
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : "non-finite";
  if (typeof v === "boolean") return v ? "yes" : "no";
  return String(v);
}

function renderKpiAndPreview(run) {
  const kpi = $("customKpi");
  const preview = $("customPreview");
  if (!kpi || !preview) return;
  kpi.replaceChildren();
  preview.replaceChildren();
  const summary = run && run.result && run.result.summary ? run.result.summary : {};
  const keys = Object.keys(summary).slice(0, 4);
  for (const k of keys) {
    const item = document.createElement("div");
    item.className = "custom-kpi-item";
    const label = document.createElement("span");
    label.className = "custom-kpi-label";
    label.textContent = k;
    const value = document.createElement("span");
    value.className = "custom-kpi-value";
    value.textContent = kpiValue(summary[k]);
    item.appendChild(label);
    item.appendChild(value);
    kpi.appendChild(item);
  }
  kpi.hidden = keys.length === 0;
  const rows = run && run.result && Array.isArray(run.result.rows) ? run.result.rows.slice(0, 5) : [];
  if (rows.length) {
    const cols = [];
    for (const row of rows) for (const k of Object.keys(row)) if (cols.indexOf(k) < 0) cols.push(k);
    const use = cols.slice(0, 6);
    const table = document.createElement("table");
    const caption = document.createElement("caption");
    caption.textContent = "Preview: first " + rows.length + " sample rows";
    table.appendChild(caption);
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const c of use) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = c;
      hr.appendChild(th);
    }
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    for (const row of rows) {
      const tr = document.createElement("tr");
      for (const c of use) {
        const td = document.createElement("td");
        const v = row[c];
        td.textContent = Array.isArray(v) ? v.map(kpiValue).join(", ") : kpiValue(v);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    preview.appendChild(table);
  }
  preview.hidden = rows.length === 0;
}

function clearKpiAndPreview() {
  const kpi = $("customKpi");
  const preview = $("customPreview");
  if (kpi) { kpi.replaceChildren(); kpi.hidden = true; }
  if (preview) { preview.replaceChildren(); preview.hidden = true; }
}


let activeWorker = null;
let activeTimer = null;
let activeWorkers = 0;
let runSeq = 0;
let lastRun = null;

function setStatus(state, text) {
  const el = $("customRunnerPanel");
  if (el) { el.setAttribute("data-status", state); el.setAttribute("data-active-workers", String(activeWorkers)); }
  const st = $("customStatus");
  if (st) st.textContent = text;
}

function stopWorker() {
  if (activeTimer !== null) { clearTimeout(activeTimer); activeTimer = null; }
  if (activeWorker) { activeWorker.terminate(); activeWorker = null; activeWorkers = 0; }
}

function kernelSpec() {
  return CUSTOM_KERNELS[$("customKernel").value];
}

function renderParamInputs() {
  const host = $("customParams");
  host.replaceChildren();
  const spec = kernelSpec();
  for (const name of Object.keys(spec.params)) {
    const s = spec.params[name];
    const wrap = document.createElement("label");
    wrap.className = "custom-field";
    const span = document.createElement("span");
    span.textContent = s.type === "vec4"
      ? name + " (4 numbers, " + s.min + " to " + s.max + ")"
      : name + " (" + s.type + ", " + s.min + " to " + s.max + ")";
    const input = document.createElement("input");
    input.id = "customParam_" + name;
    input.name = name;
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = Array.isArray(s.default) ? s.default.join(", ") : String(s.default);
    input.setAttribute("data-kind", s.type);
    wrap.appendChild(span);
    wrap.appendChild(input);
    host.appendChild(wrap);
  }
}

function parseNumberText(text) {
  const t = String(text).trim();
  if (t === "") return "";
  const n = Number(t);
  return Number.isFinite(n) ? n : t; // leave bad strings for the validator to reject
}

function readRecipeFromForm() {
  const spec = kernelSpec();
  const params = {};
  for (const name of Object.keys(spec.params)) {
    const input = $("customParam_" + name);
    const s = spec.params[name];
    if (s.type === "vec4") params[name] = input.value.split(",").map(parseNumberText);
    else params[name] = parseNumberText(input.value);
  }
  const recipe = { kernel: $("customKernel").value, params };
  const label = $("customLabel").value;
  if (label !== "") recipe.label = label;
  return recipe;
}

function fillForm(recipe) {
  if (recipe && typeof recipe.kernel === "string" && CUSTOM_KERNELS[recipe.kernel]) $("customKernel").value = recipe.kernel;
  renderParamInputs();
  const spec = kernelSpec();
  const params = recipe && recipe.params && typeof recipe.params === "object" ? recipe.params : {};
  for (const name of Object.keys(spec.params)) {
    if (params[name] === undefined) continue;
    $("customParam_" + name).value = Array.isArray(params[name]) ? params[name].join(", ") : String(params[name]);
  }
  $("customLabel").value = recipe && typeof recipe.label === "string" ? recipe.label : "";
}

function showErrors(errors) {
  const list = $("customErrors");
  list.replaceChildren();
  for (const e of errors) {
    const li = document.createElement("li");
    li.textContent = e;
    list.appendChild(li);
  }
  list.hidden = errors.length === 0;
}

function setDownloads(enabled) {
  for (const id of ["customResultJsonBtn", "customCsvBtn", "customReceiptBtn", "customExportRecipeBtn"]) $(id).disabled = !enabled;
}

function showReceipt(run) {
  $("customOrigin").textContent = run.receipt.origin;
  $("customRecipeId").textContent = run.receipt.recipeId;
  $("customRecipeHash").textContent = run.receipt.recipeHash;
  $("customResultHash").textContent = run.receipt.resultHash;
  $("customSummary").textContent = JSON.stringify(run.result.summary);
  $("customRunnerPanel").setAttribute("data-recipe-hash", run.receipt.recipeHash);
  $("customRunnerPanel").setAttribute("data-result-hash", run.receipt.resultHash);
  $("customRunnerPanel").setAttribute("data-origin", run.receipt.origin);
}

function clearReceipt() {
  clearKpiAndPreview();
  for (const id of ["customOrigin", "customRecipeId", "customRecipeHash", "customResultHash", "customSummary"]) $(id).textContent = "-";
  const p = $("customRunnerPanel");
  p.setAttribute("data-recipe-hash", "");
  p.setAttribute("data-result-hash", "");
  p.setAttribute("data-origin", "");
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readTimeout() {
  const n = Number($("customTimeout").value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_TIMEOUT_MS;
  return Math.min(MAX_TIMEOUT_MS, Math.max(50, Math.floor(n)));
}

function runRecipe() {
  stopWorker();
  lastRun = null;
  setDownloads(false);
  clearReceipt();
  const recipe = readRecipeFromForm();
  const v = validateCustomRecipe(recipe);
  if (!v.ok) {
    showErrors(v.errors);
    setStatus("INVALID_RECIPE", "Invalid recipe: " + v.errors.length + " error(s)");
    $("customProgress").value = 0;
    return;
  }
  showErrors([]);
  const id = ++runSeq;
  const timeoutMs = readTimeout();
  let worker;
  try {
    worker = new Worker(WORKER_URL, { type: "module" });
  } catch (err) {
    setStatus("ERROR", "Worker failed to start: " + err.message);
    return;
  }
  activeWorker = worker;
  activeWorkers = 1;
  $("customRunBtn").disabled = true;
  $("customCancelBtn").disabled = false;
  $("customProgress").value = 0.2;
  setStatus("RUNNING", "Running " + v.recipe.kernel + " in Web Worker (timeout " + timeoutMs + " ms)");
  activeTimer = setTimeout(() => {
    if (id !== runSeq) return;
    stopWorker();
    $("customRunBtn").disabled = false;
    $("customCancelBtn").disabled = true;
    $("customProgress").value = 0;
    setStatus("TIMED_OUT", "TIMED_OUT: worker terminated after " + timeoutMs + " ms");
  }, timeoutMs);
  worker.addEventListener("message", (event) => {
    const msg = event.data || {};
    if (msg.id !== id || id !== runSeq) return;
    stopWorker();
    $("customRunBtn").disabled = false;
    $("customCancelBtn").disabled = true;
    if (!msg.ok) {
      showErrors(msg.errors || []);
      $("customProgress").value = 0;
      setStatus(msg.status || "ERROR", (msg.status || "ERROR") + ": " + (msg.errors || []).join("; "));
      return;
    }
    lastRun = msg;
    showReceipt(msg);
    document.dispatchEvent(new CustomEvent("fractals:custom-run", { detail: { run: msg } }));
    renderKpiAndPreview(msg);
    setDownloads(true);
    $("customProgress").value = 1;
    setStatus("OK", "OK: " + msg.receipt.recipeId + " (" + CUSTOM_ORIGIN + ")");
  });
  worker.addEventListener("error", (event) => {
    if (id !== runSeq) return;
    stopWorker();
    $("customRunBtn").disabled = false;
    $("customCancelBtn").disabled = true;
    setStatus("ERROR", "Worker error: " + (event.message || "unknown"));
  });
  worker.postMessage({ id, recipe: v.recipe });
}

function cancelRun() {
  if (!activeWorker) return;
  runSeq++;
  stopWorker();
  $("customRunBtn").disabled = false;
  $("customCancelBtn").disabled = true;
  $("customProgress").value = 0;
  setStatus("CANCELED", "CANCELED: worker terminated");
}

function importRecipeText(text) {
  const v = validateCustomRecipe(text);
  if (!v.ok) {
    showErrors(v.errors);
    setStatus("INVALID_RECIPE", "Import rejected: " + v.errors.length + " error(s)");
    return;
  }
  fillForm(v.recipe);
  showErrors([]);
  setStatus("IDLE", "Imported recipe for " + v.recipe.kernel);
}

function buildShareUrl(recipe) {
  const param = encodeRecipeToUrlParam(recipe);
  const base = window.location.origin + window.location.pathname;
  return base + "?recipe=" + encodeURIComponent(param) + "#customRunnerSection";
}

function loadRecipeFromUrl() {
  if (typeof window === "undefined" || !window.location || !window.location.search) return false;
  const param = new URLSearchParams(window.location.search).get("recipe");
  if (param === null || param === "") return false;
  const v = decodeRecipeFromUrlParam(param);
  if (!v.ok) {
    showErrors(v.errors);
    setStatus("INVALID_RECIPE", "URL ?recipe= rejected: " + v.errors.length + " error(s)");
    return true;
  }
  fillForm(v.recipe);
  $("customRecipeJson").value = exportRecipeJson(v.recipe);
  showErrors([]);
  setStatus("IDLE", "Loaded shared recipe from URL for " + v.recipe.kernel);
  return true;
}

export function mountCustomRunner() {
  if (!$("customRunnerPanel")) return;
  $("customKernel").addEventListener("change", () => { renderParamInputs(); renderPresetChips(); });
  renderParamInputs();
  renderPresetChips();
  $("customKernel").addEventListener("change", renderPresetChips);
  $("customRunBtn").addEventListener("click", runRecipe);
  $("customCancelBtn").addEventListener("click", cancelRun);
  $("customExportRecipeBtn").addEventListener("click", () => {
    const recipe = lastRun ? lastRun.recipe : readRecipeFromForm();
    try {
      const text = exportRecipeJson(recipe);
      $("customRecipeJson").value = text;
      download("custom-recipe.json", text, "application/json");
    } catch (e) { showErrors([String(e.message)]); }
  });
  $("customImportBtn").addEventListener("click", () => importRecipeText($("customRecipeJson").value));
  const shareBtn = $("customShareBtn");
  if (shareBtn) {
    shareBtn.addEventListener("click", () => {
      const recipe = lastRun ? lastRun.recipe : readRecipeFromForm();
      const v = validateCustomRecipe(recipe);
      if (!v.ok) {
        showErrors(v.errors);
        setStatus("INVALID_RECIPE", "Cannot share invalid recipe: " + v.errors.length + " error(s)");
        return;
      }
      showErrors([]);
      const url = buildShareUrl(v.recipe);
      let note = shareBtn.parentNode.querySelector(".custom-share-copied");
      if (!note) {
        note = document.createElement("span");
        note.className = "custom-share-copied";
        note.setAttribute("role", "status");
        shareBtn.insertAdjacentElement("afterend", note);
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(url).then(
          () => { note.textContent = "Copied!"; setStatus("IDLE", "Share link copied (" + url.length + " chars, zero storage)"); },
          () => { note.textContent = "Copy failed; link ready"; setStatus("IDLE", "Share link ready: " + url); }
        );
      } else {
        note.textContent = "Share link ready";
        setStatus("IDLE", "Share link ready: " + url);
      }
    });
  }
  $("customImportFile").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > MAX_RECIPE_BYTES) {
      showErrors(["import: file exceeds " + MAX_RECIPE_BYTES + " bytes"]);
      setStatus("INVALID_RECIPE", "Import rejected: file exceeds " + MAX_RECIPE_BYTES + " bytes");
      return;
    }
    file.text().then((t) => { $("customRecipeJson").value = t; importRecipeText(t); });
  });
  $("customResultJsonBtn").addEventListener("click", () => { if (lastRun) download(lastRun.receipt.recipeId + "-result.json", JSON.stringify(lastRun.result, null, 2) + "\n", "application/json"); });
  $("customReceiptBtn").addEventListener("click", () => { if (lastRun) download(lastRun.receipt.recipeId + "-receipt.json", JSON.stringify(Object.assign({}, lastRun.receipt, { recipe: lastRun.recipe }), null, 2) + "\n", "application/json"); });
  $("customCsvBtn").addEventListener("click", () => { if (lastRun) download(lastRun.receipt.recipeId + "-result.csv", lastRun.csv, "text/csv"); });
  setDownloads(false);
  $("customExportRecipeBtn").disabled = false;
  clearReceipt();
  if (!loadRecipeFromUrl()) setStatus("IDLE", "Idle");
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountCustomRunner);
  else mountCustomRunner();
}
