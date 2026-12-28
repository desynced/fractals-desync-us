/* v2.7.1 Guided Investigation 02 (Entry 08) UI controller.
 * Reuses lesson-engine.js and entry08-calc.js (no second solver, no storage).
 * Strict input validation, single validated snapshot, stale guards, focus retention.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { ENTRY08_LESSON, HINT_LEVELS } from "/fractals/lessons/lessons-data.js";
import { createLessonEngine } from "/fractals/lessons/lesson-engine.js";
import {
  validateEntry08Inputs, buildEntry08Pair, buildRefinementStudy,
  buildEntry08NotebookJson, buildEntry08NotebookCsv,
} from "/fractals/lessons/entry08-calc.js";

const $ = (id) => document.getElementById(id);

const FIELD_META = [
  { key: "tau", inputId: "inv08Tau", errId: "inv08TauErr" },
  { key: "steps", inputId: "inv08Steps", errId: "inv08StepsErr" },
  { key: "seed", inputId: "inv08Seed", errId: "inv08SeedErr" },
  { key: "samples", inputId: "inv08Samples", errId: "inv08SamplesErr" },
];

function el(tag, attrs, text) {
  const n = document.createElement(tag);
  if (attrs) for (const k of Object.keys(attrs)) n.setAttribute(k === "className" ? "class" : k, String(attrs[k]));
  if (text !== undefined) n.textContent = text;
  return n;
}

function fmt(v) {
  if (v === null || v === undefined) return "suppressed";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "non-finite";
    if (v !== 0 && (Math.abs(v) < 1e-4 || Math.abs(v) >= 1e7)) return v.toExponential(4);
    return String(Number(v.toPrecision(8)));
  }
  return String(v);
}

function readRawInputs() {
  return {
    tau: $("inv08Tau").value,
    steps: $("inv08Steps").value,
    seed: $("inv08Seed").value,
    samples: $("inv08Samples").value,
  };
}

function downloadFile(name, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function addKpi(host, label, val) {
  const box = el("div", { className: "gd-kpi" });
  box.appendChild(el("span", { className: "gd-kpi-label" }, label));
  box.appendChild(el("span", { className: "gd-kpi-val" }, String(val)));
  host.appendChild(box);
}

function buildTable(caption, headers, rows) {
  const t = el("table");
  t.appendChild(el("caption", {}, caption));
  const thead = el("thead");
  const hr = el("tr");
  for (const h of headers) hr.appendChild(el("th", { scope: "col" }, h));
  thead.appendChild(hr);
  t.appendChild(thead);
  const tbody = el("tbody");
  for (const r of rows) {
    const tr = el("tr");
    for (const c of r) tr.appendChild(el("td", {}, String(c)));
    tbody.appendChild(tr);
  }
  t.appendChild(tbody);
  return t;
}

/* Single validated snapshot shared by KPIs, tables, links, JSON, and CSV. */
let validSnapshot = null;
let isStale = false;

function setExportControlsEnabled(enabled, compareHref) {
  $("gdExportJsonBtn").disabled = !enabled;
  $("gdExportCsvBtn").disabled = !enabled;
  const link = $("gdCompareLink");
  if (enabled && compareHref) {
    link.setAttribute("href", compareHref);
    link.removeAttribute("aria-disabled");
    link.removeAttribute("tabindex");
  } else {
    link.removeAttribute("href");
    link.setAttribute("aria-disabled", "true");
    link.setAttribute("tabindex", "-1");
  }
}

function applyFieldValidationUI(validation) {
  for (const f of FIELD_META) {
    const inp = $(f.inputId);
    const errEl = $(f.errId);
    const msg = validation.fieldErrors[f.key] || "";
    if (msg) {
      inp.setAttribute("aria-invalid", "true");
      if (errEl) errEl.textContent = msg;
    } else {
      inp.removeAttribute("aria-invalid");
      if (errEl) errEl.textContent = "";
    }
  }
  const banner = $("gdParamStatus");
  const stageEl = $("gdStage");
  if (!validation.ok) {
    banner.hidden = false;
    banner.textContent = "STALE: Invalid input (" + validation.errors.join(" ") + ") Previous results are retained below and exports/compare are disabled until corrected.";
    stageEl.setAttribute("data-stale", "true");
  } else {
    banner.hidden = true;
    banner.textContent = "";
    stageEl.setAttribute("data-stale", "false");
  }
}

const engine = createLessonEngine(ENTRY08_LESSON, { onStage: () => render() });

function renderStageContent(stage, snapshot) {
  const kpis = $("gdKpis");
  const tw = $("gdTableWrap");
  const act = $("gdStageActions");
  kpis.replaceChildren();
  tw.replaceChildren();
  act.replaceChildren();

  const pair = snapshot.pair;
  if (!pair.ok) {
    kpis.appendChild(el("p", {}, "Invalid parameters: " + pair.errors.join("; ")));
    return;
  }

  if (stage.hash === "history") {
    const L = pair.firstEligibleStep;
    const minSteps = pair.minStepsToObserveTransition;
    addKpi(kpis, "Physical lag D", fmt(pair.lagTime));
    addKpi(kpis, "Lag slots L (r=1)", pair.lagSlots);
    addKpi(kpis, "First eligible step", pair.transitionObserved ? String(L) + " (observed)" : String(L) + " (beyond horizon; need steps >= " + minSteps + ")");
    addKpi(kpis, "Sample 0 x0", fmt(pair.x0));

    if (!pair.transitionObserved) {
      tw.appendChild(el("p", { className: "research-note", id: "gdHorizonNote" },
        "Delay transition at step L = " + L + " lies beyond the observed horizon (steps = " + pair.params.steps +
        ", T = " + fmt(pair.horizon) + "). At r = 1, set steps >= " + minSteps +
        " to observe step L. Showing available constant-prehistory rows below; note that a trajectory at equilibrium need not visibly change even when eligible."));
      const rows = [];
      const start = Math.max(0, pair.hermiteTrace.trace.length - 6);
      for (let i = start; i < pair.hermiteTrace.trace.length; i++) {
        const tr = pair.hermiteTrace.trace[i];
        rows.push([tr.step, fmt(tr.t), tr.j, fmt(tr.d0), fmt(tr.dm), fmt(tr.d1)]);
      }
      tw.appendChild(buildTable("Available constant-prehistory steps (transition step L = " + L + " not yet reached)", ["step n", "t", "j = n - L", "d0", "dm (Hermite)", "d1"], rows));
    } else {
      const start = Math.max(0, L - 2);
      const end = Math.min(pair.hermiteTrace.trace.length, L + 4);
      const rows = [];
      for (let i = start; i < end; i++) {
        const tr = pair.hermiteTrace.trace[i];
        rows.push([tr.step, fmt(tr.t), tr.j, fmt(tr.d0), fmt(tr.dm), fmt(tr.d1)]);
      }
      tw.appendChild(el("p", { className: "research-note", id: "gdHorizonNote" },
        "Step L = " + L + " is the first eligible step where delayed interpolation leaves constant prehistory (a trajectory at equilibrium need not visibly change)."));
      tw.appendChild(buildTable("Delayed midpoint transition around first eligible step L = " + L, ["step n", "t", "j = n - L", "d0", "dm (Hermite)", "d1"], rows));
    }
  } else if (stage.hash === "stages") {
    const L = pair.firstEligibleStep;
    const minSteps = pair.minStepsToObserveTransition;
    const n = pair.transitionObserved ? L : Math.max(0, pair.hermiteTrace.trace.length - 1);
    const tr = pair.hermiteTrace.trace[n];
    addKpi(kpis, "Inspected step n", pair.transitionObserved ? String(n) : String(n) + " (prehistory; L=" + L + " needs steps >= " + minSteps + ")");
    addKpi(kpis, "Frozen delayed xd", fmt(pair.frozenTrace.delayedTrace[n]));
    addKpi(kpis, "Hermite midpoint dm", fmt(tr.dm));
    addKpi(kpis, "k4 vs F(y,d1)", fmt(Math.abs(tr.k4 - tr.fAccepted)));
    if (!pair.transitionObserved) {
      tw.appendChild(el("p", { className: "research-note", id: "gdHorizonNote" },
        "First eligible transition step L = " + L + " lies beyond steps = " + pair.params.steps +
        " (need steps >= " + minSteps + " at r = 1). Showing final available prehistory step n = " + n + " where delayed inputs remain constant at x0."));
    }
    tw.appendChild(buildTable("RK4 stage delayed inputs at step n = " + n, ["Stage", "Frozen delayed input", "Hermite delayed input", "Hermite stage slope"], [
      ["k1", fmt(pair.frozenTrace.delayedTrace[n]), fmt(tr.d0), fmt(tr.k1)],
      ["k2 (midpoint)", fmt(pair.frozenTrace.delayedTrace[n]), fmt(tr.dm), fmt(tr.k2)],
      ["k3 (midpoint)", fmt(pair.frozenTrace.delayedTrace[n]), fmt(tr.dm), fmt(tr.k3)],
      ["k4 (right end)", fmt(pair.frozenTrace.delayedTrace[n]), fmt(tr.d1), fmt(tr.k4)],
    ]));
  } else if (stage.hash === "refine") {
    const ref = snapshot.ref;
    if (ref && ref.ok) {
      const multi = pair.params.samples > 1;
      const prefix = multi ? "Sample 0 " : "";
      addKpi(kpis, "Fixed lag D", fmt(ref.lagTime));
      addKpi(kpis, "Fixed horizon T", fmt(ref.horizon));
      addKpi(kpis, prefix + "|X1 - X2|", fmt(ref.diff12));
      addKpi(kpis, prefix + "|X2 - X4|", fmt(ref.diff24));
      addKpi(kpis, prefix + "Ratio |X1-X2|/|X2-X4|", ref.ratioSuppressed ? "suppressed (near floor)" : fmt(ref.ratio));
      const caption = multi
        ? "Refinement at fixed D and T (MG-HERMITE-08-v2, sample 0 of " + pair.params.samples + ")"
        : "Refinement at fixed D and T (MG-HERMITE-08-v2, sample 0)";
      tw.appendChild(buildTable(caption, ["r", "internal step h", "lag slots L", multi ? "sample 0 finalX(T)" : "finalX(T)", "resultHash prefix"], [
        [1, fmt(ref.runs[1].result.summary.dt), ref.runs[1].result.summary.lagSamples, fmt(ref.x1), ref.runs[1].receipt.resultHash.slice(0, 16)],
        [2, fmt(ref.runs[2].result.summary.dt), ref.runs[2].result.summary.lagSamples, fmt(ref.x2), ref.runs[2].receipt.resultHash.slice(0, 16)],
        [4, fmt(ref.runs[4].result.summary.dt), ref.runs[4].result.summary.lagSamples, fmt(ref.x4), ref.runs[4].receipt.resultHash.slice(0, 16)],
      ]));
    }
  } else if (stage.hash === "replay") {
    addKpi(kpis, "Frozen recipeId", pair.legacyRun.receipt.recipeId);
    addKpi(kpis, "Hermite recipeId", pair.hermiteRun.receipt.recipeId);
    addKpi(kpis, "Max |finalX(B)-finalX(A)|", pair.discrepancy.paired ? fmt(pair.discrepancy.maxAbsDiscrepancy) : "unpaired");
    tw.appendChild(buildTable("Paired replay digests (discrepancy, not accuracy)", ["Method", "runnerVersion", "recipeId", "resultHash"], [
      ["MG-FROZEN-08-v1", pair.legacyRun.receipt.runnerVersion, pair.legacyRun.receipt.recipeId, pair.legacyRun.receipt.resultHash],
      ["MG-HERMITE-08-v2", pair.hermiteRun.receipt.runnerVersion, pair.hermiteRun.receipt.recipeId, pair.hermiteRun.receipt.resultHash],
    ]));
    const pre = el("pre", { className: "gd-code", id: "gdCliCommands" }, [
      "# Download entry-08-investigation-notebook.json below, then extract and verify:",
      pair.cliCommands.extractBundles,
      pair.cliCommands.verifyLegacy,
      pair.cliCommands.verifyHermite,
    ].join("\n"));
    act.appendChild(pre);
  }
}

function render() {
  const activeEl = document.activeElement;
  const activeFocusId = activeEl && activeEl.getAttribute ? activeEl.getAttribute("data-focus-id") : null;

  const idx = engine.index;
  const stage = ENTRY08_LESSON.stages[idx];
  const validation = validateEntry08Inputs(readRawInputs());
  applyFieldValidationUI(validation);

  if (validation.ok) {
    const pair = buildEntry08Pair(validation.params);
    const ref = stage.hash === "refine" ? buildRefinementStudy(validation.params) : null;
    validSnapshot = { params: validation.params, pair, ref };
    isStale = !pair.ok;
    setExportControlsEnabled(pair.ok, pair.ok ? pair.researchCompareUrl : null);
  } else {
    isStale = true;
    setExportControlsEnabled(false, null);
  }

  // Stage nav
  const nav = $("gdNav");
  nav.replaceChildren();
  ENTRY08_LESSON.stages.forEach((st, i) => {
    const b = el("button", { type: "button", "data-focus-id": "gdNav-" + i }, st.nav);
    if (i === idx) b.setAttribute("aria-current", "step");
    b.addEventListener("click", () => engine.go(i));
    nav.appendChild(b);
  });

  $("gdLabel").textContent = stage.label;
  $("gdTitle").textContent = stage.title;
  $("gdSummary").textContent = stage.summary;
  $("gdTask").textContent = stage.task;
  $("gdPrevBtn").disabled = idx === 0;
  $("gdNextBtn").disabled = idx === ENTRY08_LESSON.stages.length - 1;

  // Predict widget
  const predHost = $("gdPredict");
  predHost.replaceChildren();
  predHost.appendChild(el("p", {}, stage.predict.prompt));
  const opts = el("div", { className: "gd-predict-opts" });
  const chosen = engine.getPrediction(idx);
  stage.predict.options.forEach((opt, oi) => {
    const b = el("button", { type: "button", "aria-pressed": chosen === oi ? "true" : "false", "data-focus-id": "gdPred-" + oi }, opt);
    b.addEventListener("click", () => { engine.setPrediction(idx, oi); render(); });
    opts.appendChild(b);
  });
  predHost.appendChild(opts);
  if (chosen !== null) {
    const msg = (chosen === stage.predict.answer ? "Prediction matches: " : "Check the evidence: ") + stage.predict.reveal;
    predHost.appendChild(el("p", { className: "research-note" }, msg));
  }

  // Stage KPIs & table from single validated snapshot (retained as STALE if inputs invalid)
  if (validSnapshot) {
    if (stage.hash === "refine" && !validSnapshot.ref && !isStale) {
      validSnapshot.ref = buildRefinementStudy(validSnapshot.params);
    }
    renderStageContent(stage, validSnapshot);
  }

  // 3 progressive hints
  const hintsHost = $("gdHints");
  hintsHost.replaceChildren();
  stage.hints.forEach((txt, hi) => {
    const open = engine.hintOpen(idx, hi);
    const b = el("button", { type: "button", "aria-expanded": open ? "true" : "false", "data-focus-id": "gdHint-" + hi }, (open ? "Hide " : "Show ") + HINT_LEVELS[hi]);
    b.addEventListener("click", () => { engine.toggleHint(idx, hi); render(); });
    hintsHost.appendChild(b);
    if (open) hintsHost.appendChild(el("p", { className: "research-note" }, txt));
  });

  // Restore focus to rebuilt logical control (never steals focus from inputs/textarea)
  if (activeFocusId) {
    const nextFocus = document.querySelector('[data-focus-id="' + activeFocusId + '"]');
    if (nextFocus && typeof nextFocus.focus === "function") {
      nextFocus.focus({ preventScroll: true });
    }
  }
}

for (const f of FIELD_META) {
  $(f.inputId).addEventListener("input", () => render());
}
$("gdPrevBtn").addEventListener("click", () => engine.prev());
$("gdNextBtn").addEventListener("click", () => engine.next());

$("gdCompareLink").addEventListener("click", (ev) => {
  if (isStale || !validSnapshot || !validSnapshot.pair.ok) ev.preventDefault();
});

$("gdExportJsonBtn").addEventListener("click", () => {
  if (isStale || !validSnapshot || !validSnapshot.pair.ok) return;
  const idx = engine.index;
  const stageHash = ENTRY08_LESSON.stages[idx].hash;
  const ref = stageHash === "refine" ? validSnapshot.ref : null;
  const rec = buildEntry08NotebookJson({
    stage: stageHash,
    prediction: engine.getPrediction(idx),
    observation: $("gdNotes").value,
  }, validSnapshot.pair, ref);
  downloadFile("entry-08-investigation-notebook.json", JSON.stringify(rec, null, 2) + "\n", "application/json");
});

$("gdExportCsvBtn").addEventListener("click", () => {
  if (isStale || !validSnapshot || !validSnapshot.pair.ok) return;
  const csv = buildEntry08NotebookCsv(validSnapshot.pair, $("gdNotes").value);
  downloadFile("entry-08-investigation-pair.csv", csv, "text/csv");
});

engine.mount();
