/* v2.4.0 progressive-disclosure console layout for the reading and interactive hubs.
 * Adds a plain-English "What this page does" opener, goal cards, a knowledge-level
 * bar, at-a-glance status pills with the (Toy) guardrail, native
 * <details class="advanced-drawer"> wrappers around existing controls (nodes are
 * moved, never cloned, so no <input> is duplicated), and a guided Next Step trail.
 * On / the console is injected by site/app.js only while the directory is shown,
 * so the synced viewer index shells stay byte-identical apart from the stamp.
 * Zero storage, zero innerHTML, same-origin only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import { syncAdvancedDrawers, currentDocLevel, applyLevel, isLevelExplicitInUrl } from "./doc-level.js?v=74";
import { fractals } from "./fractals/registry.js?v=74";

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function levelCopy(level, text) {
  const p = el("p", "hub-level-copy", text);
  p.setAttribute("data-for-level", level);
  return p;
}

const GOALS = [
  ["/", "Explore", "Interactive visuals you can drag and break in real time."],
  ["/learn/pqc", "Learn", "See why real PQC bugs happen and check wire/MTU budgets."],
  ["/labs", "Audit & Practice", "PR-review diff puzzles, printable one-page cheat sheets, and boundary test vectors."],
  ["/research", "Reproduce & Verify", "Share exact #customRunnerSection&recipe= repros, diff two runs, and see what Lean 4 proves vs. doesn't."],
];

const NEXT = {
  "/": ["/learn/pqc", "See a bug break", "Open the PQC Flaw Simulator and watch a toy implementation leave the exact oracle."],
  "/learn/pqc": ["/labs", "Practice on a PR diff", "Try the Spot the PQC Bug cards and the printable code-review cheat sheets."],
  "/labs": ["/research", "Share a #customRunnerSection&recipe= repro", "Run a custom recipe and copy a link that reproduces the exact same result."],
  "/research": ["/verify", "Check what Lean 4 proves", "See which invariants are machine-checked and which claims stay outside the proof."],
  "/verify": ["/", "Explore the " + fractals.length + " instruments", "Go back to the directory and drag the live visuals yourself."],
  "/findings": ["/learn/pqc", "See a bug break", "Open the PQC Flaw Simulator and watch a toy implementation leave the exact oracle."],
};

const OPENERS = {
  "/": {
    title: "What this page does",
    intuitive: "Pick a picture, drag it, and watch the math move. Every card is a live visual you can change in real time.",
    practitioner: "Directory of " + fractals.length + " interactive WebGL2 instruments across geometry, dynamics, and post-quantum math, with presets and telemetry. Five viewers also export CSV.",
    research: "Directory of " + fractals.length + " instruments; frozen recipes for Entries 01-14 and SHA-256 receipts are reproduced on /research and checked against Lean 4 scope on /verify.",
  },
  "/learn/pqc": {
    title: "What this page does",
    intuitive: "Watch a toy lock work, then press Inject Known Flaw and see where it breaks. Nothing here is a real cryptographic break.",
    practitioner: "Five toy PQC failure labs (ML-KEM rounding, ML-DSA rejection, HQC cliff, SIDH splitting, UOV/MAYO Oil) with PR-ready auditor checklists and a hybrid wire/MTU budget.",
    research: "Reduced-parameter models of PQC failure modes tied to #recipe= repros, SHA-256 receipts, and Lean 4 theorem names where a theorem exists.",
  },
  "/labs": {
    title: "What this page does",
    intuitive: "Short practice sheets and spot-the-bug puzzles. Read a small code change and decide whether it hides a mistake.",
    practitioner: "Audit and practice kit: printable mini-labs, 1-page PQC code-review cheat sheets, Spot the PQC Bug PR-review diffs, and boundary test vectors.",
    research: "Audit and practice kit with course alignment, invariant checks, and deterministic boundary vectors with SHA-256 receipts, complementary to NIST ACVP.",
  },
  "/research": {
    title: "What this page does",
    intuitive: "Run an experiment, then share a link that makes it happen exactly the same way again.",
    practitioner: "Reproduce experiments: run registered fixtures or your own custom recipe, share #customRunnerSection&recipe= links, diff two runs, and download SHA-256 receipts.",
    research: "Provenance portal: deterministic recipe and result hashes, side-by-side #recipeDiffSection&recipeA=&recipeB= deltas, and explicit separation of runtime parity, Python, SageMath, and Lean 4 claims.",
  },
  "/verify": {
    title: "What this page does",
    intuitive: "See which math checks pass, and read plainly what a proof does and does not cover.",
    practitioner: "Run the CPU invariant suite and GPU differential checks on this device, and read the Lean 4 and SageMath CI status.",
    research: "Formal Lean 4 theorem scope, independent SageMath cross-checks, CPU Float64 invariants, and GPU Float32 differential checks, with the Trust-Boundary Card separating proved from outside-the-proof claims.",
  },
  "/findings": {
    title: "What this page does",
    intuitive: "Short write-ups of what worked, what broke, and what is still open, each tied to a live visual.",
    practitioner: "Curated finding briefs with outcome and domain filters, the DATA-ATLAS-001 dataset package, and the failure atlas graph.",
    research: "STUDY-001 finding briefs grounded in verified v1.4.0 reference outputs, with dataset checksums and relationship-graph provenance.",
  },
};

function hubPath() {
  let p = location.pathname.replace(/\/+$/, "") || "/";
  if (p === "/index.html") p = "/";
  p = p.replace(/\.html$/, "");
  return p;
}

function buildOpener(path) {
  const o = OPENERS[path];
  if (!o) return null;
  const box = el("section", "hub-opener");
  box.setAttribute("aria-label", o.title);
  box.appendChild(el("p", "hub-opener-title", o.title));
  box.appendChild(levelCopy("intuitive", o.intuitive));
  box.appendChild(levelCopy("practitioner", o.practitioner));
  box.appendChild(levelCopy("research", o.research));
  const goals = el("nav", "hub-goals");
  goals.setAttribute("aria-label", "Choose by goal");
  for (const [href, name, desc] of GOALS) {
    const a = el("a", "hub-goal");
    a.setAttribute("href", href);
    if (href === path || (path === "/verify" && href === "/research")) a.setAttribute("aria-current", "true");
    a.appendChild(el("span", "hub-goal-name", name));
    a.appendChild(el("span", "hub-goal-desc", desc));
    goals.appendChild(a);
  }
  if (path === "/") {
    box.appendChild(goals);
  } else {
    const det = el("details", "hub-goals-drawer");
    det.appendChild(el("summary", null, "Choose by goal (Explore, Learn, Audit, Reproduce)"));
    det.appendChild(goals);
    box.appendChild(det);
  }
  return box;
}

function buildLevelBar(idPrefix) {
  const bar = el("div", "hub-level-bar pqc-level-bar");
  const label = el("span", "pqc-level-label", "Knowledge level");
  label.id = idPrefix + "LevelLabel";
  const group = el("div", "pqc-level-toggle hub-level-toggle");
  group.setAttribute("role", "group");
  group.setAttribute("aria-labelledby", label.id);
  for (const lv of ["intuitive", "practitioner", "research"]) {
    const b = el("button", null, lv.charAt(0).toUpperCase() + lv.slice(1));
    b.type = "button";
    b.setAttribute("data-level-set", lv);
    b.setAttribute("aria-pressed", "false");
    group.appendChild(b);
  }
  bar.appendChild(label);
  bar.appendChild(group);
  return bar;
}

function buildStatusRow(pills, kpis) {
  const row = el("div", "hub-status-row");
  row.setAttribute("data-hub-status", "1");
  for (const [text, state, key] of pills) {
    const s = el("span", "hub-pill", text);
    s.setAttribute("data-state", state);
    if (key) s.setAttribute("data-pill", key);
    row.appendChild(s);
  }
  for (const [k, v, key] of kpis) {
    const card = el("span", "hub-kpi");
    card.appendChild(el("span", "hub-kpi-k", k));
    const val = el("span", "hub-kpi-v", v);
    if (key) val.setAttribute("data-kpi", key);
    card.appendChild(val);
    row.appendChild(card);
  }
  const wrap = el("div", "hub-status");
  wrap.appendChild(row);
  wrap.appendChild(el("p", "hub-toy-note", "Reduced-parameter toy model"));
  return wrap;
}

function buildNext(path) {
  const n = NEXT[path];
  if (!n) return null;
  const box = el("nav", "hub-next");
  box.setAttribute("aria-label", "Next step");
  box.appendChild(el("span", "hub-next-label", "Next step"));
  const a = el("a", "hub-next-link", n[1] + " ->");
  a.setAttribute("href", n[0]);
  box.appendChild(a);
  box.appendChild(el("span", "hub-next-desc", n[2]));
  return box;
}

function makeDrawer(kind, summaryText) {
  const d = document.createElement("details");
  d.className = "advanced-drawer";
  d.setAttribute("data-drawer", kind);
  d.appendChild(el("summary", null, summaryText));
  return d;
}

/* Moves existing nodes (never clones) into one native details drawer. */
function wrapNodes(nodes, kind, summaryText) {
  nodes = nodes.filter((n) => n && n.nodeType === 1);
  if (!nodes.length) return null;
  const first = nodes[0];
  const parent = first.parentNode;
  if (!parent || (parent.classList && parent.classList.contains("advanced-drawer"))) return null;
  const d = makeDrawer(kind, summaryText);
  parent.insertBefore(d, first);
  for (const n of nodes) d.appendChild(n);
  return d;
}

function wrapEach(selector, kind, summaryText) {
  for (const n of document.querySelectorAll(selector)) wrapNodes([n], kind, summaryText);
}

function siblingsFrom(start) {
  const out = [];
  let n = start;
  while (n) {
    out.push(n);
    n = n.nextSibling;
  }
  return out.filter((x) => x.nodeType === 1);
}

function siblingsUntil(start, stopSelector) {
  const out = [];
  let n = start;
  while (n && !(n.nodeType === 1 && n.matches(stopSelector))) {
    if (n.nodeType === 1) out.push(n);
    n = n.nextSibling;
  }
  return out;
}

function insertAfter(ref, node) {
  if (ref && node) ref.parentNode.insertBefore(node, ref.nextSibling);
}

/* ---------------- status pills that follow live state ---------------- */

function setPill(pill, text, state) {
  if (!pill) return;
  if (pill.textContent !== text) pill.textContent = text;
  if (pill.getAttribute("data-state") !== state) pill.setAttribute("data-state", state);
}

function watchLabPills() {
  const panels = document.querySelectorAll(".pqc-lab-panel[data-lab-panel]");
  const update = () => {
    for (const panel of panels) {
      const pill = panel.querySelector('[data-pill="lab"]');
      const flaw = panel.querySelector("[data-seg-flaw]");
      const on = !!(flaw && flaw.getAttribute("aria-pressed") === "true");
      setPill(pill, on ? "Flaw Active (Toy)" : "Spec-Compliant (Toy)", on ? "bad" : "ok");
    }
  };
  update();
  const mo = new MutationObserver(update);
  for (const b of document.querySelectorAll(".pqc-lab-panel [data-seg-flaw], .pqc-lab-panel [data-seg-spec]")) {
    mo.observe(b, { attributes: true, attributeFilter: ["aria-pressed"] });
  }
}

function watchRunnerPill() {
  const panel = document.getElementById("customRunnerPanel");
  const pill = document.querySelector('[data-pill="runner"]');
  const kpi = document.querySelector('[data-kpi="runner"]');
  if (!panel || !pill) return;
  const update = () => {
    const st = String(panel.getAttribute("data-status") || "IDLE").toUpperCase();
    const hash = panel.getAttribute("data-result-hash") || "";
    let text = "Runner Idle (Toy)";
    let state = "idle";
    if (st === "DONE" || st === "OK" || st === "COMPLETE") { text = "Receipt Ready (Toy)"; state = "ok"; }
    else if (st === "RUNNING" || st === "PENDING") { text = "Running (Toy)"; state = "warn"; }
    else if (st === "ERROR" || st === "INVALID" || st === "TIMEOUT" || st === "CANCELLED") { text = st.charAt(0) + st.slice(1).toLowerCase() + " (Toy)"; state = "bad"; }
    setPill(pill, text, state);
    if (kpi) kpi.textContent = hash ? hash.slice(0, 12) : "-";
  };
  update();
  new MutationObserver(update).observe(panel, { attributes: true });
}

function watchVerifyPill() {
  const sum = document.getElementById("runSummary");
  const pill = document.querySelector('[data-pill="verify"]');
  if (!sum || !pill) return;
  const update = () => {
    const t = (sum.textContent || "").trim().toLowerCase();
    if (!t || t === "idle") setPill(pill, "Not Run Yet (Toy)", "idle");
    else if (/fail|error/.test(t)) setPill(pill, "Check Failed (Toy)", "bad");
    else if (/pass|ok|done/.test(t)) setPill(pill, "Checks Passed (Toy)", "ok");
    else setPill(pill, "Running (Toy)", "warn");
  };
  update();
  new MutationObserver(update).observe(sum, { childList: true, characterData: true, subtree: true, attributes: true });
}

/* ---------------- per-hub setup ---------------- */

function setupPqc() {
  for (const panel of document.querySelectorAll(".pqc-lab-panel[data-lab-panel]")) {
    const controls = panel.querySelector(".pqc-lab-controls");
    if (controls && !controls.querySelector("[data-pill='lab']")) {
      const status = buildStatusRow([["Spec-Compliant (Toy)", "ok", "lab"]], []);
      status.classList.add("hub-status-lab");
      controls.insertBefore(status, controls.firstChild);
    }
    if (controls) {
      const seg = controls.querySelector(".pqc-seg");
      if (seg) wrapNodes(siblingsFrom(seg.nextSibling), "practitioner", "Advanced controls and sliders");
    }
    const audit = panel.querySelector(".pqc-audit");
    if (audit) wrapNodes(Array.from(audit.children), "practitioner", "Checklist details: Admin gate, Engineer proof, handoff");
    const trace = panel.querySelector(".pqc-trace");
    if (trace) wrapNodes([trace], "practitioner", "Execution trace overlay (toy timing model)");
  }
  wrapEach("#wireBudget", "practitioner", "Hybrid Wire-Budget and MTU Bar");
  wrapEach("#failureClasses", "research", "Known PQC Failure Classes and Lean 4 mapping");
  wrapEach("#termCards", "practitioner", "Key Terms");
  watchLabPills();
}

function setupResearch() {
  const runner = document.getElementById("customRunnerSection");
  if (runner && !runner.querySelector("[data-pill='runner']")) {
    const status = buildStatusRow([["Runner Idle (Toy)", "idle", "runner"]], [["resultHash", "-", "runner"]]);
    const h2 = document.getElementById("customRunnerTitle");
    insertAfter(h2, status);
  }
  wrapEach("#customParams", "practitioner", "Raw recipe parameters");
  const receipt = document.getElementById("customReceipt");
  if (receipt) {
    const nodes = [receipt].concat(siblingsFrom(receipt.nextSibling));
    const d = wrapNodes(nodes, "practitioner", "SHA-256 receipt and recipe JSON import");
    // The level-aware "Explain what just happened" takeaway stays outside the drawer
    // so it is visible in every level right after a run.
    const take = document.getElementById("customTakeaway");
    if (d && take && d.contains(take)) d.parentNode.insertBefore(take, d);
  }
  const diff = document.getElementById("recipeDiffSection");
  if (diff) {
    const h2 = document.getElementById("recipeDiffTitle");
    if (h2) wrapNodes(siblingsFrom(h2.nextSibling), "practitioner", "Compare Two Recipes (#recipeDiffSection recipeA and recipeB)");
  }
  watchRunnerPill();
}

function setupVerify() {
  const card = document.querySelector("main .verify-card");
  if (card && !card.querySelector("[data-pill='verify']")) {
    const status = buildStatusRow(
      [["Not Run Yet (Toy)", "idle", "verify"]],
      [["Lean 4", "CI-verified"], ["SageMath", "CI-verified"], ["CPU + GPU", "run on this device"]]
    );
    const layers = card.querySelector(".verify-layers");
    if (layers) card.insertBefore(status, layers);
    else card.appendChild(status);
  }
  const scope = document.getElementById("scopeTable");
  if (scope) {
    const holder = scope.closest(".table-scroll") || scope;
    const h2 = holder.previousElementSibling;
    const nodes = [];
    if (h2 && h2.tagName === "H2") nodes.push(h2);
    const p = h2 && h2.previousElementSibling;
    if (p && p.tagName === "P" && /^Each live entry is classified/.test(p.textContent || "")) nodes.unshift(p);
    nodes.push(holder);
    wrapNodes(nodes, "practitioner", "Scope classification table");
  }
  const lean = document.getElementById("lean-proofs");
  if (lean) wrapNodes([lean].concat(siblingsUntil(lean.nextSibling, "section")), "research", "Formal Lean 4 proofs and theorem table");
  const trust = document.getElementById("trustBoundaryCard");
  if (trust) wrapNodes([trust], "practitioner", "Trust Boundary: what Lean 4 proves vs. what it doesn't");
  watchVerifyPill();
}

function setupLabs() {
  const first = document.querySelector("main .labs-card");
  if (first && !first.querySelector("[data-pill='labs']")) {
    const status = buildStatusRow(
      [["Practice Kit (Toy)", "ok", "labs"]],
      [["mini-labs", "4"], ["cheat sheets", "4"], ["Spot the Bug cards", "5"]]
    );
    const h1 = first.querySelector("h1");
    insertAfter(h1, status);
  }
  const course = document.querySelector("main .labs-card .table-scroll");
  if (course) {
    let h2 = course.previousElementSibling;
    if (h2 && h2.tagName === "P") h2 = h2.previousElementSibling;
    const nodes = [];
    if (h2 && h2.tagName === "H2") {
      nodes.push(h2);
      const p = h2.nextElementSibling;
      if (p && p.tagName === "P" && p !== course) nodes.push(p);
    }
    nodes.push(course);
    wrapNodes(nodes, "practitioner", "Course-alignment table");
  }
  wrapEach("#bvOutput", "research", "Boundary vector JSON and SHA-256 receipt");
}

function setupFindings() {
  const card = document.querySelector("main .research-card");
  if (card && !card.querySelector("[data-pill='findings']")) {
    const status = buildStatusRow([["Curated Briefs (Toy models)", "ok", "findings"]], [["dataset", "DATA-ATLAS-001"]]);
    const h1 = card.querySelector("h1");
    insertAfter(h1, status);
  }
  wrapEach("#DATA-ATLAS-001", "research", "Dataset Package: DATA-ATLAS-001 checksums");
  wrapEach("#atlasGraphSection", "practitioner", "Mathematical Failure Atlas Graph");
}

function setupIndex(main) {
  const content = main.querySelector(".terminal-content");
  if (!content || content.querySelector("[data-hub-status]")) return null;
  const status = buildStatusRow([["18 Live Instruments (Toy models where noted)", "ok", "index"]], [["tracks", "2"], ["WebGL2", "required"]]);
  const intro = content.querySelector(".dir-intro");
  if (intro) intro.insertBefore(status, intro.firstChild);
  const notes = content.querySelector("details.dir-progress-toggle");
  if (notes) {
    notes.classList.add("advanced-drawer");
    notes.setAttribute("data-drawer", "practitioner");
  }
  return content;
}

let mounted = false;

export function mountHubConsole(pathOverride) {
  const path = pathOverride || hubPath();
  if (!OPENERS[path]) return false;
  if (document.querySelector(".hub-opener")) return false;
  const main = document.querySelector("main");
  if (!main) return false;
  let anchorCard = main.querySelector(":scope > section");
  let before = null;
  if (path === "/") {
    const content = setupIndex(main);
    if (!content) return false;
    before = content.querySelector(".dir-intro");
    anchorCard = content;
  } else if (path === "/learn/pqc") {
    setupPqc();
    before = anchorCard;
  } else {
    if (path === "/research") setupResearch();
    else if (path === "/verify") setupVerify();
    else if (path === "/labs") setupLabs();
    else if (path === "/findings") setupFindings();
    before = anchorCard ? anchorCard.firstElementChild : null;
  }
  const opener = buildOpener(path);
  const host = path === "/" ? anchorCard : anchorCard;
  if (opener && before) before.parentNode.insertBefore(opener, before);
  else if (opener && host) host.insertBefore(opener, host.firstChild);
  if (!document.querySelector("[data-level-set]")) {
    const bar = buildLevelBar("hub");
    if (opener) opener.appendChild(bar);
  }
  // /learn/pqc keeps its single existing Knowledge level toggle (no duplicate toggle).
  const next = buildNext(path);
  if (next) {
    if (path === "/") {
      const content = main.querySelector(".terminal-content");
      content.appendChild(next);
    } else {
      main.appendChild(next);
    }
  }
  document.documentElement.setAttribute("data-hub-console", path === "/" ? "index" : path.slice(1).replace(/\//g, "-"));
  // Repaint aria-pressed on toggles created after doc-level.js mounted.
  applyLevel(currentDocLevel(), { writeQuery: isLevelExplicitInUrl() });
  mounted = true;
  return true;
}

export function hubConsoleMounted() {
  return mounted;
}

if (typeof document !== "undefined" && !document.body.classList.contains("silo-index")) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => mountHubConsole());
  else mountHubConsole();
}
