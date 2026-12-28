/* v2.6.0 Custom Recipe Runner UI for /research.
 * Executes custom recipes in a dedicated module Web Worker with hard timeout
 * termination and Cancel. Separates current form draft from immutable lastRun
 * with explicit run IDs and stale-result guards. Share payloads use URL #hash
 * fragments (with legacy ?recipe= read compatibility). Zero browser storage.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import {
  CUSTOM_KERNELS, CUSTOM_METHOD_CARDS, DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS, MAX_RECIPE_BYTES,
  CUSTOM_RUNNER_VERSION, CUSTOM_RUNNER_HERMITE_VERSION, MG_HERMITE_METHOD_ID, MG_FROZEN_METHOD_ALIAS,
  getCustomMethodCard, getKernelParamSpec, copyEntry08AsHermite,
  validateCustomRecipe, exportRecipeJson, CUSTOM_ORIGIN,
  encodeRecipeToUrlParam, decodeRecipeFromUrlParam,
} from "./custom-runner-core.js";

const WORKER_URL = "/fractals/research/custom-runner-worker.js?v=71";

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

let activeWorker = null;
let activeTimer = null;
let activeWorkers = 0;
let runSeq = 0;
let draftSeq = 0;
let lastRun = null;
let lastRunStale = false;
let blockedByBadLink = false;
let entry08Method = MG_HERMITE_METHOD_ID;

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

function activeVersionAndMethod() {
  const k = $("customKernel").value;
  if (k === "entry-08" && entry08Method === MG_HERMITE_METHOD_ID) {
    return { runnerVersion: CUSTOM_RUNNER_HERMITE_VERSION, methodId: MG_HERMITE_METHOD_ID };
  }
  return { runnerVersion: CUSTOM_RUNNER_VERSION, methodId: null };
}

function kernelParamSpec() {
  const k = $("customKernel").value;
  const vm = activeVersionAndMethod();
  return getKernelParamSpec(k, vm.runnerVersion, vm.methodId);
}

function kernelSpec() {
  return CUSTOM_KERNELS[$("customKernel").value];
}

function updateEntry08Derived() {
  const el = $("customEntry08Derived");
  if (!el) return;
  const k = $("customKernel").value;
  if (k !== "entry-08") { el.hidden = true; el.textContent = ""; return; }
  const tauEl = $("customParam_tau");
  const stepsEl = $("customParam_steps");
  const refEl = $("customParam_refinement");
  const tau = tauEl ? Number(tauEl.value) : 10;
  const steps = stepsEl ? Number(stepsEl.value) : 64;
  const r = (entry08Method === MG_HERMITE_METHOD_ID && refEl) ? Number(refEl.value) : 1;
  if (!Number.isFinite(tau) || !Number.isFinite(steps) || !Number.isFinite(r) || r <= 0) {
    el.hidden = false;
    el.textContent = "Derived grid: waiting for valid tau, steps, refinement.";
    return;
  }
  const H = 0.025;
  const h = H / r;
  const L = (tau - 1) * r;
  const D = (tau - 1) * H;
  const T = steps * H;
  el.hidden = false;
  el.textContent = "Derived grid: physical lag D = " + D.toFixed(4) + ", lag slots L = " + L +
    ", internal step h = " + h.toFixed(5) + ", horizon T = " + T.toFixed(3) +
    " (" + (entry08Method === MG_HERMITE_METHOD_ID ? MG_HERMITE_METHOD_ID + " / 1.2.0" : MG_FROZEN_METHOD_ALIAS + " / 1.1.0") + ").";
}

function renderMethodControls() {
  const panel = $("customRunnerPanel");
  if (!panel) return;
  let wrap = $("customMethodWrap");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.id = "customMethodWrap";
    wrap.className = "custom-method-controls";
    const lbl = document.createElement("label");
    lbl.className = "custom-field";
    const sp = document.createElement("span");
    sp.textContent = "Entry 08 solver method";
    const sel = document.createElement("select");
    sel.id = "customMethodSelect";
    const optH = document.createElement("option");
    optH.value = MG_HERMITE_METHOD_ID;
    optH.textContent = "MG-HERMITE-08-v2 (Cubic Hermite DDE, runner 1.2.0)";
    const optF = document.createElement("option");
    optF.value = MG_FROZEN_METHOD_ALIAS;
    optF.textContent = "MG-FROZEN-08-v1 (Legacy frozen-delay RK4, runner 1.1.0)";
    sel.appendChild(optH);
    sel.appendChild(optF);
    sel.addEventListener("change", () => {
      const preserved = {};
      const sharedNames = ["beta", "gamma", "tau", "steps", "samples", "seed"];
      for (const name of sharedNames) {
        const inp = $("customParam_" + name);
        if (inp) preserved[name] = inp.value;
      }
      entry08Method = sel.value;
      markDraftDirty("changed method to " + entry08Method);
      renderParamInputs();
      for (const name of sharedNames) {
        if (Object.prototype.hasOwnProperty.call(preserved, name)) {
          const inp = $("customParam_" + name);
          if (inp) inp.value = preserved[name];
        }
      }
      renderMethodControls();
      renderMethodCard();
      updateEntry08Derived();
    });
    lbl.appendChild(sp);
    lbl.appendChild(sel);
    wrap.appendChild(lbl);

    const cpBtn = document.createElement("button");
    cpBtn.type = "button";
    cpBtn.id = "customCopyHermiteBtn";
    cpBtn.textContent = "[ copy as hermite ]";
    cpBtn.addEventListener("click", () => {
      const draft = readRecipeFromForm();
      const cp = copyEntry08AsHermite(draft);
      if (!cp.ok) { showErrors(cp.errors); return; }
      markDraftDirty("copied as MG-HERMITE-08-v2");
      fillForm(cp.recipe);
      renderMethodControls();
      renderMethodCard();
      updateEntry08Derived();
    });
    wrap.appendChild(cpBtn);

    const derived = document.createElement("p");
    derived.id = "customEntry08Derived";
    derived.className = "research-note";
    wrap.appendChild(derived);

    const presets = $("customPresets");
    if (presets) presets.insertAdjacentElement("beforebegin", wrap);
    else panel.prepend(wrap);
  }
  const is08 = $("customKernel").value === "entry-08";
  wrap.hidden = !is08;
  const sel = $("customMethodSelect");
  if (sel) sel.value = entry08Method;
  const cpBtn = $("customCopyHermiteBtn");
  if (cpBtn) cpBtn.hidden = !(is08 && entry08Method !== MG_HERMITE_METHOD_ID);
  updateEntry08Derived();
}

function renderMethodCard() {
  const panel = $("customRunnerPanel");
  if (!panel) return;
  renderMethodControls();
  let card = $("customMethodCard");
  if (!card) {
    card = document.createElement("div");
    card.id = "customMethodCard";
    card.className = "custom-method-card research-note";
    const presets = $("customPresets");
    if (presets) presets.insertAdjacentElement("beforebegin", card);
    else panel.prepend(card);
  }
  const k = $("customKernel").value;
  const spec = CUSTOM_KERNELS[k];
  const vm = activeVersionAndMethod();
  const mc = getCustomMethodCard(k, vm.methodId);
  card.replaceChildren();
  if (!spec || !mc) return;
  const title = document.createElement("strong");
  title.textContent = "Method card (" + spec.title + (vm.methodId ? " - " + vm.methodId : "") + "): ";
  card.appendChild(title);
  card.appendChild(document.createTextNode(
    mc.equation + " Units: " + mc.units + " Observable: " + mc.observable +
    " Stopping: " + mc.stoppingRule + " Scope: " + mc.relationToFrozen
  ));
}

function setResultDownloads(enabled) {
  for (const id of ["customResultJsonBtn", "customCsvBtn", "customReceiptBtn"]) {
    const b = $(id);
    if (b) b.disabled = !enabled;
  }
}

function markDraftDirty(reason) {
  draftSeq++;
  blockedByBadLink = false;
  if ($("customRunBtn")) $("customRunBtn").disabled = false;
  if (activeWorker) {
    runSeq++;
    stopWorker();
    if ($("customCancelBtn")) $("customCancelBtn").disabled = true;
    if ($("customProgress")) $("customProgress").value = 0;
  }
  if (lastRun) {
    lastRunStale = true;
    setResultDownloads(false);
    const panel = $("customRunnerPanel");
    if (panel) panel.setAttribute("data-result-stale", "1");
    setStatus("STALE", "Draft modified (" + reason + ") since " + lastRun.runId + " (" + lastRun.receipt.recipeId + "). Run again to refresh results.");
    document.dispatchEvent(new CustomEvent("fractals:custom-draft-dirty", { detail: { reason, lastRunId: lastRun.runId } }));
  }
}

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
      markDraftDirty("preset " + preset.label);
      fillForm({ kernel, params: preset.params, label: preset.label.slice(0, 64) });
      renderPresetChips();
      renderMethodCard();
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
  const keys = Object.keys(summary).slice(0, 6);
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
    caption.textContent = "Preview (" + run.runId + "): first " + rows.length + " sample rows";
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

function renderParamInputs() {
  const host = $("customParams");
  host.replaceChildren();
  const k = $("customKernel").value;
  const paramsSpec = kernelParamSpec();
  for (const name of Object.keys(paramsSpec)) {
    const s = paramsSpec[name];
    const wrap = document.createElement("label");
    wrap.className = "custom-field";
    const span = document.createElement("span");
    if (k === "entry-08" && name === "tau") {
      span.textContent = "tau (legacy buffer slots, integer, " + s.min + " to " + s.max + ")";
    } else if (s.allowed) {
      span.textContent = name + " (allowed: " + s.allowed.join(", ") + ")";
    } else {
      span.textContent = s.type === "vec4"
        ? name + " (4 numbers, " + s.min + " to " + s.max + ")"
        : name + " (" + s.type + ", " + s.min + " to " + s.max + ")";
    }
    const input = document.createElement("input");
    input.id = "customParam_" + name;
    input.name = name;
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = Array.isArray(s.default) ? s.default.join(", ") : String(s.default);
    input.setAttribute("data-kind", s.type);
    input.addEventListener("input", () => {
      markDraftDirty("edited " + name);
      if (k === "entry-08") updateEntry08Derived();
    });
    wrap.appendChild(span);
    wrap.appendChild(input);
    host.appendChild(wrap);
  }
  updateEntry08Derived();
}

function parseNumberText(text) {
  const t = String(text).trim();
  if (t === "") return "";
  const n = Number(t);
  return Number.isFinite(n) ? n : t; // leave bad strings for the validator to reject
}

function readRecipeFromForm() {
  const k = $("customKernel").value;
  const vm = activeVersionAndMethod();
  const paramsSpec = kernelParamSpec();
  const params = {};
  for (const name of Object.keys(paramsSpec)) {
    const input = $("customParam_" + name);
    const s = paramsSpec[name];
    if (s.type === "vec4") params[name] = input.value.split(",").map(parseNumberText);
    else params[name] = parseNumberText(input.value);
  }
  const recipe = { kernel: k, runnerVersion: vm.runnerVersion, params };
  if (vm.methodId) recipe.methodId = vm.methodId;
  const label = $("customLabel").value;
  if (label !== "") recipe.label = label;
  return recipe;
}

function fillForm(recipe) {
  if (recipe && typeof recipe.kernel === "string" && CUSTOM_KERNELS[recipe.kernel]) {
    $("customKernel").value = recipe.kernel;
    if (recipe.kernel === "entry-08") {
      if (recipe.runnerVersion === CUSTOM_RUNNER_HERMITE_VERSION && recipe.methodId === MG_HERMITE_METHOD_ID) {
        entry08Method = MG_HERMITE_METHOD_ID;
      } else if (recipe.runnerVersion === CUSTOM_RUNNER_VERSION || (recipe.runnerVersion === undefined && recipe.methodId === undefined && recipe.params && recipe.params.refinement === undefined)) {
        entry08Method = MG_FROZEN_METHOD_ALIAS;
      }
    }
  }
  renderParamInputs();
  const paramsSpec = kernelParamSpec();
  const params = recipe && recipe.params && typeof recipe.params === "object" ? recipe.params : {};
  for (const name of Object.keys(paramsSpec)) {
    if (params[name] === undefined) continue;
    const inp = $("customParam_" + name);
    if (inp) inp.value = Array.isArray(params[name]) ? params[name].join(", ") : String(params[name]);
  }
  $("customLabel").value = recipe && typeof recipe.label === "string" ? recipe.label : "";
  renderMethodControls();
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

function showReceipt(run) {
  $("customOrigin").textContent = run.receipt.origin + " (" + run.runId + ")";
  $("customRecipeId").textContent = run.receipt.recipeId;
  $("customRecipeHash").textContent = run.receipt.recipeHash;
  $("customResultHash").textContent = run.receipt.resultHash;
  $("customSummary").textContent = JSON.stringify(run.result.summary);
  const p = $("customRunnerPanel");
  p.setAttribute("data-recipe-hash", run.receipt.recipeHash);
  p.setAttribute("data-result-hash", run.receipt.resultHash);
  p.setAttribute("data-origin", run.receipt.origin);
  p.setAttribute("data-run-id", run.runId);
  p.setAttribute("data-result-stale", "0");
}

function clearReceipt() {
  clearKpiAndPreview();
  for (const id of ["customOrigin", "customRecipeId", "customRecipeHash", "customResultHash", "customSummary"]) $(id).textContent = "-";
  const p = $("customRunnerPanel");
  p.setAttribute("data-recipe-hash", "");
  p.setAttribute("data-result-hash", "");
  p.setAttribute("data-origin", "");
  p.setAttribute("data-run-id", "");
  p.setAttribute("data-result-stale", "0");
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
  if (blockedByBadLink) {
    setStatus("INVALID_RECIPE", "Shared link was invalid. Edit a parameter, choose a preset, or import a valid recipe before running.");
    return;
  }
  stopWorker();
  lastRun = null;
  lastRunStale = false;
  setResultDownloads(false);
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
  const myDraftSeq = draftSeq;
  const runId = "RUN-" + id;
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
  setStatus("RUNNING", "Running " + runId + " (" + v.recipe.kernel + ") in Web Worker (timeout " + timeoutMs + " ms)");
  activeTimer = setTimeout(() => {
    if ((event.data && event.data.id !== id) || id !== runSeq || myDraftSeq !== draftSeq) return;
    stopWorker();
    $("customRunBtn").disabled = false;
    $("customCancelBtn").disabled = true;
    $("customProgress").value = 0;
    setStatus("TIMED_OUT", "TIMED_OUT (" + runId + "): worker terminated after " + timeoutMs + " ms");
  }, timeoutMs);
  worker.addEventListener("message", (event) => {
    const msg = event.data || {};
    if (msg.id !== id || id !== runSeq || myDraftSeq !== draftSeq) return;
    stopWorker();
    $("customRunBtn").disabled = false;
    $("customCancelBtn").disabled = true;
    if (!msg.ok) {
      showErrors(msg.errors || []);
      $("customProgress").value = 0;
      setStatus(msg.status || "ERROR", (msg.status || "ERROR") + ": " + (msg.errors || []).join("; "));
      return;
    }
    const completedRun = Object.freeze({
      ok: true,
      runId,
      recipe: structuredClone(msg.recipe),
      receipt: structuredClone(msg.receipt),
      result: structuredClone(msg.result),
      csv: msg.csv,
    });
    lastRun = completedRun;
    lastRunStale = false;
    showReceipt(completedRun);
    document.dispatchEvent(new CustomEvent("fractals:custom-run", { detail: { run: completedRun } }));
    renderKpiAndPreview(completedRun);
    setResultDownloads(true);
    $("customProgress").value = 1;
    const isEntry04Incomplete = completedRun.result.kernel === "entry-04" &&
      completedRun.result.summary && completedRun.result.summary.completedSamples === 0;
    if (isEntry04Incomplete) {
      setStatus("INCOMPLETE", "INCOMPLETE (" + runId + "): " + completedRun.receipt.recipeId + " - 0 of " + completedRun.result.summary.samples + " completed at " + completedRun.result.summary.requestedSteps + " steps");
    } else {
      setStatus("OK", "OK (" + runId + "): " + completedRun.receipt.recipeId + " (" + CUSTOM_ORIGIN + ")");
    }
  });
  worker.addEventListener("error", (event) => {
    if (id !== runSeq || myDraftSeq !== draftSeq) return;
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
  markDraftDirty("import");
  const v = validateCustomRecipe(text);
  if (!v.ok) {
    showErrors(v.errors);
    setStatus("INVALID_RECIPE", "Import rejected: " + v.errors.length + " error(s)");
    return;
  }
  fillForm(v.recipe);
  renderPresetChips();
  renderMethodCard();
  showErrors([]);
  setStatus("IDLE", "Imported draft recipe for " + v.recipe.kernel + " (not yet run)");
}

/* Medium #8: encode share payload in the URL #hash fragment so it never
 * travels to the origin on HTTP GET or enters SW Cache Storage. */
function buildShareUrl(recipe) {
  const param = encodeRecipeToUrlParam(recipe);
  const base = window.location.origin + window.location.pathname;
  return base + "#customRunnerSection&recipe=" + encodeURIComponent(param);
}

function extractUrlParam(name) {
  if (typeof window === "undefined" || !window.location) return null;
  const rawHash = (window.location.hash || "").replace(/^#/, "");
  if (rawHash) {
    for (const part of rawHash.split("&")) {
      const eq = part.indexOf("=");
      if (eq > 0 && part.slice(0, eq) === name) {
        try { return decodeURIComponent(part.slice(eq + 1)); } catch (_) { return part.slice(eq + 1); }
      }
    }
  }
  if (window.location.search) {
    const q = new URLSearchParams(window.location.search).get(name);
    if (q !== null && q !== "") return q;
  }
  return null;
}

function loadRecipeFromUrl() {
  const param = extractUrlParam("recipe");
  if (param === null || param === "") return false;
  markDraftDirty("shared URL");
  const v = decodeRecipeFromUrlParam(param);
  if (!v.ok) {
    blockedByBadLink = true;
    showErrors(v.errors);
    setStatus("INVALID_RECIPE", "Shared recipe link rejected: " + v.errors.length + " error(s). Edit a field or pick a preset to clear.");
    if ($("customRunBtn")) $("customRunBtn").disabled = true;
    return true;
  }
  blockedByBadLink = false;
  if ($("customRunBtn")) $("customRunBtn").disabled = false;
  fillForm(v.recipe);
  renderPresetChips();
  renderMethodCard();
  $("customRecipeJson").value = exportRecipeJson(v.recipe);
  showErrors([]);
  setStatus("IDLE", "Loaded shared recipe from URL for " + v.recipe.kernel);
  const sec = $("customRunnerSection");
  if (sec && typeof sec.scrollIntoView === "function" && (window.location.hash || "").indexOf("customRunnerSection") >= 0) {
    sec.scrollIntoView();
  }
  return true;
}

export function mountCustomRunner() {
  if (!$("customRunnerPanel")) return;
  $("customKernel").addEventListener("change", () => {
    if ($("customKernel").value === "entry-08") entry08Method = MG_HERMITE_METHOD_ID;
    markDraftDirty("kernel changed");
    renderParamInputs();
    renderPresetChips();
    renderMethodCard();
  });
  $("customLabel").addEventListener("input", () => markDraftDirty("label edited"));
  $("customTimeout").addEventListener("input", () => markDraftDirty("timeout edited"));
  renderParamInputs();
  renderPresetChips();
  renderMethodCard();
  $("customRunBtn").addEventListener("click", runRecipe);
  $("customCancelBtn").addEventListener("click", cancelRun);
  $("customExportRecipeBtn").addEventListener("click", () => {
    const recipe = readRecipeFromForm();
    try {
      const text = exportRecipeJson(recipe);
      showErrors([]);
      $("customRecipeJson").value = text;
      download("custom-recipe.json", text, "application/json");
    } catch (e) {
      showErrors([String(e.message)]);
      setStatus("INVALID_RECIPE", "Cannot export invalid draft recipe");
    }
  });
  $("customImportBtn").addEventListener("click", () => importRecipeText($("customRecipeJson").value));
  const shareBtn = $("customShareBtn");
  if (shareBtn) {
    shareBtn.addEventListener("click", () => {
      const recipe = readRecipeFromForm();
      const v = validateCustomRecipe(recipe);
      if (!v.ok) {
        showErrors(v.errors);
        setStatus("INVALID_RECIPE", "Cannot share invalid draft recipe: " + v.errors.length + " error(s)");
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
          () => { note.textContent = "Copied!"; setStatus("IDLE", "Share link copied (" + url.length + " chars, #hash fragment; visible in browser history/pasted links)"); },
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
  $("customResultJsonBtn").addEventListener("click", () => { if (lastRun && !lastRunStale) download(lastRun.receipt.recipeId + "-result.json", JSON.stringify(lastRun.result, null, 2) + "\n", "application/json"); });
  $("customReceiptBtn").addEventListener("click", () => { if (lastRun && !lastRunStale) download(lastRun.receipt.recipeId + "-receipt.json", JSON.stringify(Object.assign({}, lastRun.receipt, { recipe: lastRun.recipe }), null, 2) + "\n", "application/json"); });
  $("customCsvBtn").addEventListener("click", () => { if (lastRun && !lastRunStale) download(lastRun.receipt.recipeId + "-result.csv", lastRun.csv, "text/csv"); });
  setResultDownloads(false);
  $("customExportRecipeBtn").disabled = false;
  clearReceipt();
  if (!loadRecipeFromUrl()) setStatus("IDLE", "Idle");
  window.addEventListener("hashchange", () => { loadRecipeFromUrl(); });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountCustomRunner);
  else mountCustomRunner();
}
