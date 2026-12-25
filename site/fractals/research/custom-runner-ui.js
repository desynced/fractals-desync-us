/* v1.8.0 Custom Recipe Runner UI for /research.
 * Executes custom recipes in a dedicated module Web Worker with hard timeout
 * termination and Cancel. Zero browser storage.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import {
  CUSTOM_KERNELS, DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS, validateCustomRecipe, exportRecipeJson, CUSTOM_ORIGIN,
} from "./custom-runner-core.js";

const WORKER_URL = "/fractals/research/custom-runner-worker.js?v=59";

const $ = (id) => document.getElementById(id);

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
  $("customKernel").addEventListener("change", () => { renderParamInputs(); });
  renderParamInputs();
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
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(url).then(
          () => setStatus("IDLE", "Share link copied (" + url.length + " chars, zero storage)"),
          () => setStatus("IDLE", "Share link ready: " + url)
        );
      } else {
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
  $("customReceiptBtn").addEventListener("click", () => { if (lastRun) download(lastRun.receipt.recipeId + "-receipt.json", JSON.stringify(lastRun.receipt, null, 2) + "\n", "application/json"); });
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
