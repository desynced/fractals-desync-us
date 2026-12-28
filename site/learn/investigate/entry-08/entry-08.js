/* v2.7.0 Guided Investigation 02 (Entry 08) UI controller.
 * Reuses lesson-engine.js and entry08-calc.js (no second solver, no storage).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { ENTRY08_LESSON, HINT_LEVELS } from "/fractals/lessons/lessons-data.js";
import { createLessonEngine } from "/fractals/lessons/lesson-engine.js";
import {
  buildEntry08Pair, buildRefinementStudy, buildEntry08NotebookJson, buildEntry08NotebookCsv,
} from "/fractals/lessons/entry08-calc.js";

const $ = (id) => document.getElementById(id);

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

function readParams() {
  const clampInt = (id, lo, hi, def) => {
    const v = Math.floor(Number($(id).value));
    return Number.isInteger(v) && v >= lo && v <= hi ? v : def;
  };
  return {
    beta: 2.0,
    gamma: 1.0,
    tau: clampInt("inv08Tau", 2, 32, 10),
    steps: clampInt("inv08Steps", 8, 256, 64),
    seed: clampInt("inv08Seed", 0, 4294967295, 7),
    samples: clampInt("inv08Samples", 1, 64, 1),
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

const engine = createLessonEngine(ENTRY08_LESSON, { onStage: () => render() });

function render() {
  const idx = engine.index;
  const stage = ENTRY08_LESSON.stages[idx];
  const params = readParams();
  const pair = buildEntry08Pair(params);

  // Stage nav
  const nav = $("gdNav");
  nav.replaceChildren();
  ENTRY08_LESSON.stages.forEach((st, i) => {
    const b = el("button", { type: "button" }, st.nav);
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
    const b = el("button", { type: "button", "aria-pressed": chosen === oi ? "true" : "false" }, opt);
    b.addEventListener("click", () => { engine.setPrediction(idx, oi); render(); });
    opts.appendChild(b);
  });
  predHost.appendChild(opts);
  if (chosen !== null) {
    const msg = (chosen === stage.predict.answer ? "Prediction matches: " : "Check the evidence: ") + stage.predict.reveal;
    predHost.appendChild(el("p", { className: "research-note" }, msg));
  }

  // Stage-specific KPIs & accessible table fallback (no canvas required)
  const kpis = $("gdKpis");
  const tw = $("gdTableWrap");
  const act = $("gdStageActions");
  kpis.replaceChildren();
  tw.replaceChildren();
  act.replaceChildren();

  if (!pair.ok) {
    kpis.appendChild(el("p", {}, "Invalid parameters: " + pair.errors.join("; ")));
  } else {
    $("gdCompareLink").setAttribute("href", pair.researchCompareUrl);
    if (stage.hash === "history") {
      addKpi(kpis, "Physical lag D", fmt(pair.lagTime));
      addKpi(kpis, "Lag slots L (r=1)", pair.lagSlots);
      addKpi(kpis, "First moving step", pair.firstMovingStep);
      addKpi(kpis, "Sample 0 x0", fmt(pair.x0));
      const start = Math.max(0, pair.firstMovingStep - 2);
      const end = Math.min(pair.hermiteTrace.trace.length, pair.firstMovingStep + 4);
      const rows = [];
      for (let i = start; i < end; i++) {
        const tr = pair.hermiteTrace.trace[i];
        rows.push([tr.step, fmt(tr.t), tr.j, fmt(tr.d0), fmt(tr.dm), fmt(tr.d1)]);
      }
      tw.appendChild(buildTable("Delayed midpoint transition around step L = " + pair.firstMovingStep, ["step n", "t", "j = n - L", "d0", "dm (Hermite)", "d1"], rows));
    } else if (stage.hash === "stages") {
      const n = Math.min(pair.firstMovingStep, pair.hermiteTrace.trace.length - 1);
      const tr = pair.hermiteTrace.trace[n];
      addKpi(kpis, "Inspected step n", n);
      addKpi(kpis, "Frozen delayed xd", fmt(pair.frozenTrace.delayedTrace[n]));
      addKpi(kpis, "Hermite midpoint dm", fmt(tr.dm));
      addKpi(kpis, "k4 vs F(y,d1)", fmt(Math.abs(tr.k4 - tr.fAccepted)));
      tw.appendChild(buildTable("RK4 stage delayed inputs at step n = " + n, ["Stage", "Frozen delayed input", "Hermite delayed input", "Hermite stage slope"], [
        ["k1", fmt(pair.frozenTrace.delayedTrace[n]), fmt(tr.d0), fmt(tr.k1)],
        ["k2 (midpoint)", fmt(pair.frozenTrace.delayedTrace[n]), fmt(tr.dm), fmt(tr.k2)],
        ["k3 (midpoint)", fmt(pair.frozenTrace.delayedTrace[n]), fmt(tr.dm), fmt(tr.k3)],
        ["k4 (right end)", fmt(pair.frozenTrace.delayedTrace[n]), fmt(tr.d1), fmt(tr.k4)],
      ]));
    } else if (stage.hash === "refine") {
      const ref = buildRefinementStudy(params);
      if (ref.ok) {
        addKpi(kpis, "Fixed lag D", fmt(ref.lagTime));
        addKpi(kpis, "Fixed horizon T", fmt(ref.horizon));
        addKpi(kpis, "|X1 - X2|", fmt(ref.diff12));
        addKpi(kpis, "|X2 - X4|", fmt(ref.diff24));
        addKpi(kpis, "Ratio |X1-X2|/|X2-X4|", ref.ratioSuppressed ? "suppressed (near floor)" : fmt(ref.ratio));
        tw.appendChild(buildTable("Refinement at fixed D and T (MG-HERMITE-08-v2)", ["r", "internal step h", "lag slots L", "finalX(T)", "resultHash prefix"], [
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
      const pre = el("pre", { className: "gd-code" }, [
        pair.cliCommands.runLegacy,
        pair.cliCommands.runHermite,
        pair.cliCommands.verifyLegacy,
        pair.cliCommands.verifyHermite,
      ].join("\n"));
      act.appendChild(pre);
    }
  }

  // 3 progressive hints
  const hintsHost = $("gdHints");
  hintsHost.replaceChildren();
  stage.hints.forEach((txt, hi) => {
    const open = engine.hintOpen(idx, hi);
    const b = el("button", { type: "button", "aria-expanded": open ? "true" : "false" }, (open ? "Hide " : "Show ") + HINT_LEVELS[hi]);
    b.addEventListener("click", () => { engine.toggleHint(idx, hi); render(); });
    hintsHost.appendChild(b);
    if (open) hintsHost.appendChild(el("p", { className: "research-note" }, txt));
  });
}

for (const id of ["inv08Tau", "inv08Steps", "inv08Seed", "inv08Samples"]) {
  $(id).addEventListener("input", () => render());
}
$("gdPrevBtn").addEventListener("click", () => engine.prev());
$("gdNextBtn").addEventListener("click", () => engine.next());

$("gdExportJsonBtn").addEventListener("click", () => {
  const pair = buildEntry08Pair(readParams());
  if (!pair.ok) return;
  const idx = engine.index;
  const rec = buildEntry08NotebookJson({
    stage: ENTRY08_LESSON.stages[idx].hash,
    prediction: engine.getPrediction(idx),
    observation: $("gdNotes").value,
  }, pair);
  downloadFile("entry-08-investigation-notebook.json", JSON.stringify(rec, null, 2) + "\n", "application/json");
});

$("gdExportCsvBtn").addEventListener("click", () => {
  const pair = buildEntry08Pair(readParams());
  if (!pair.ok) return;
  const csv = buildEntry08NotebookCsv(pair, $("gdNotes").value);
  downloadFile("entry-08-investigation-pair.csv", csv, "text/csv");
});

engine.mount();
