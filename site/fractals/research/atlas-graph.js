/* Clickable 3-Style Mathematical Failure Atlas SVG Graph (v1.5 Phase 1).
 * Driven directly from /research-data/relationship-graph.json (zero hardcoded edges).
 * Layouts:
 *   1. radial   - Radial Atlas (STUDY-001 hub -> entry sectors -> rings)
 *   2. layered  - Layered Provenance (left-to-right DAG: INS -> SCN -> EXP -> DATA/ASM -> FINDING -> STUDY)
 *   3. clusters - Domain Clusters (Geometry & Distance Estimators, Dynamical Systems, Post-Quantum & ZK)
 * Zero external dependencies, zero storage, plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { exportArtifactRecord, indexArtifactsById } from "./invenio-adapter.js";
import { applyThemeToDynamicLink } from "../../doc-theme.js";
import { PLATFORM_METADATA } from "./artifact-schema.js";
import { ATLAS_DATASET_PACKAGE } from "./catalog-data.js";

const SVG_NS = "http://www.w3.org/2000/svg";

export const AGGREGATE_DATASET_ID = "DATA-ATLAS-001";
export const RADIAL_AGGREGATE_POSITION = Object.freeze({ x: 60, y: 350 });

export const ATLAS_STYLES = [
  { id: "radial", label: "Radial Atlas" },
  { id: "layered", label: "Layered Provenance" },
  { id: "clusters", label: "Domain Clusters" },
];

const GEOMETRY_ENTRIES = new Set(["01", "02", "03", "04", "05", "06", "10"]);
const DYNAMICS_ENTRIES = new Set(["08"]);
const PQZK_ENTRIES = new Set(["07", "09", "11", "12", "13", "14"]);

function el(tag, attrs, text) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      if (k === "className") node.className = attrs[k];
      else node.setAttribute(k, attrs[k]);
    }
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      node.setAttribute(k, String(attrs[k]));
    }
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

function entryNumberOf(node) {
  if (node && node.entryNumber) return String(node.entryNumber).padStart(2, "0");
  const m = String((node && node.id) || "").match(/^(?:INS|EXP|DATA|ASM|FINDING|SCN)-0?(\d{1,2})/);
  if (m) return m[1].padStart(2, "0");
  return null;
}

function domainOfNode(node) {
  if (!node || node.artifactClass === "study") return "study";
  const num = entryNumberOf(node);
  if (num) {
    if (DYNAMICS_ENTRIES.has(num)) return "dynamics";
    if (PQZK_ENTRIES.has(num)) return "pqzk";
    if (GEOMETRY_ENTRIES.has(num)) return "geometry";
  }
  if (node.group === "pqzk") return "pqzk";
  return "geometry";
}

function shortLabel(node) {
  if (!node) return "";
  if (node.id === "STUDY-001") return "STUDY-001";
  if (node.artifactClass === "finding") return node.id.replace("FINDING-", "F-");
  if (node.artifactClass === "assumption") return node.id.replace("ASM-", "A-");
  if (node.artifactClass === "dataset") return node.id.replace("DATA-", "D-").replace("-001", "");
  if (node.artifactClass === "scene") return node.id.replace("SCN-", "S-").replace("-001", "");
  if (node.artifactClass === "experiment") return node.id.replace("EXP-", "E-").replace("-001", "");
  if (node.artifactClass === "instrument") return node.id.replace("INS-0", "I-");
  return node.id;
}

function nodeRadius(node) {
  if (!node) return 10;
  if (node.artifactClass === "study") return 26;
  if (node.artifactClass === "finding") return 16;
  if (node.artifactClass === "experiment") return 13;
  if (node.artifactClass === "instrument") return 13;
  if (node.artifactClass === "assumption") return 12;
  return 9.5;
}

export function computeRadialLayout(graph) {
  const width = 980;
  const height = 700;
  const cx = width / 2;
  const cy = height / 2;
  const pos = new Map();
  const guides = [
    { type: "circle", cx, cy, r: 108, label: "Findings & Assumptions" },
    { type: "circle", cx, cy, r: 192, label: "Experiments (EXP)" },
    { type: "circle", cx, cy, r: 266, label: "Instruments (INS) & Datasets (DATA)" },
    { type: "circle", cx, cy, r: 324, label: "Canonical Scenes (SCN)" },
  ];

  const entries = ["01", "02", "03", "04", "05", "06", "08", "10", "07", "09", "11", "12", "13", "14"];
  const angleByEntry = new Map();
  entries.forEach((num, idx) => {
    const angle = -Math.PI / 2 + (idx / entries.length) * Math.PI * 2;
    angleByEntry.set(num, angle);
  });

  const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const findings = nodes.filter((n) => n.artifactClass === "finding");
  const assumptions = nodes.filter((n) => n.artifactClass === "assumption");

  for (const n of nodes) {
    if (n.artifactClass === "study") {
      pos.set(n.id, { x: cx, y: cy, r: nodeRadius(n) });
      continue;
    }
    if (n.id === AGGREGATE_DATASET_ID) {
      // Low 2: dedicated reserved position on the left of the radial layout so
      // the aggregate package never collides with INS-005 / DATA-05-001.
      pos.set(n.id, { x: RADIAL_AGGREGATE_POSITION.x, y: RADIAL_AGGREGATE_POSITION.y, r: nodeRadius(n) });
      continue;
    }
    const num = entryNumberOf(n);
    const baseAngle = angleByEntry.has(num) ? angleByEntry.get(num) : 0;
    if (n.artifactClass === "finding") {
      const idx = findings.indexOf(n);
      const a = angleByEntry.has(num) ? baseAngle - 0.08 : (idx / Math.max(1, findings.length)) * Math.PI * 2;
      pos.set(n.id, { x: cx + Math.cos(a) * 100, y: cy + Math.sin(a) * 100, r: nodeRadius(n) });
    } else if (n.artifactClass === "assumption") {
      const idx = assumptions.indexOf(n);
      const a = angleByEntry.has(num) ? baseAngle + 0.14 : (idx / Math.max(1, assumptions.length)) * Math.PI * 2;
      pos.set(n.id, { x: cx + Math.cos(a) * 124, y: cy + Math.sin(a) * 124, r: nodeRadius(n) });
    } else if (n.artifactClass === "experiment") {
      pos.set(n.id, { x: cx + Math.cos(baseAngle) * 192, y: cy + Math.sin(baseAngle) * 192, r: nodeRadius(n) });
    } else if (n.artifactClass === "instrument") {
      const a = baseAngle - 0.08;
      pos.set(n.id, { x: cx + Math.cos(a) * 266, y: cy + Math.sin(a) * 266, r: nodeRadius(n) });
    } else if (n.artifactClass === "dataset") {
      const a = baseAngle + 0.08;
      pos.set(n.id, { x: cx + Math.cos(a) * 266, y: cy + Math.sin(a) * 266, r: nodeRadius(n) });
    } else {
      pos.set(n.id, { x: cx + Math.cos(baseAngle) * 324, y: cy + Math.sin(baseAngle) * 324, r: nodeRadius(n) });
    }
  }
  return { width, height, pos, guides, boxes: [] };
}

export function computeLayeredLayout(graph) {
  const width = 980;
  const height = 660;
  const pos = new Map();
  const cols = [
    { key: "instrument", label: "INS (14)", x: 86 },
    { key: "scene", label: "SCN (14)", x: 224 },
    { key: "experiment", label: "EXP (14)", x: 392 },
    { key: "data_asm", label: "DATA / ASM", x: 586 },
    { key: "finding", label: "FINDING (5)", x: 766 },
    { key: "study", label: "STUDY", x: 904 },
  ];

  const buckets = {
    instrument: [],
    scene: [],
    experiment: [],
    data_asm: [],
    finding: [],
    study: [],
  };

  const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const aggregateNodes = nodes.filter((n) => n.id === AGGREGATE_DATASET_ID);
  for (const n of nodes) {
    if (n.id === AGGREGATE_DATASET_ID) continue;
    if (n.artifactClass === "dataset" || n.artifactClass === "assumption") buckets.data_asm.push(n);
    else if (buckets[n.artifactClass]) buckets[n.artifactClass].push(n);
    else buckets.data_asm.push(n);
  }

  for (const key of Object.keys(buckets)) {
    buckets[key].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  }

  const topY = 66;
  const botY = height - 64;
  const guides = [];

  for (const col of cols) {
    guides.push({ type: "column", x: col.x, y1: 42, y2: height - 20, label: col.label });
    const list = buckets[col.key];
    const count = list.length;
    for (let i = 0; i < count; i++) {
      const y = count === 1 ? (topY + botY) / 2 : topY + (i / (count - 1)) * (botY - topY);
      pos.set(list[i].id, { x: col.x, y, r: nodeRadius(list[i]) });
    }
  }

  // Low 2: dedicated reserved slot for the aggregate dataset package, placed
  // below the DATA / ASM column with a clear gap.
  if (aggregateNodes.length > 0) {
    pos.set(AGGREGATE_DATASET_ID, { x: 586, y: height - 16, r: nodeRadius(aggregateNodes[0]) });
  }

  return { width, height, pos, guides, boxes: [] };
}

export function computeClusterLayout(graph) {
  const width = 980;
  const height = 700;
  const pos = new Map();
  const boxes = [
    { id: "geometry", title: "Geometry & Distance Estimators (01-06, 10)", x: 24, y: 96, w: 300, h: 580 },
    { id: "dynamics", title: "Dynamical Systems (08)", x: 344, y: 96, w: 292, h: 580 },
    { id: "pqzk", title: "Post-Quantum & ZK Cryptography (07, 09, 11-14)", x: 656, y: 96, w: 300, h: 580 },
  ];

  const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const byCluster = { geometry: [], dynamics: [], pqzk: [] };
  for (const n of nodes) {
    if (n.artifactClass === "study") {
      pos.set(n.id, { x: width / 2, y: 46, r: nodeRadius(n) });
    } else if (n.id === AGGREGATE_DATASET_ID) {
      // Low 2: dedicated reserved position for the aggregate dataset package.
      pos.set(n.id, { x: width / 2 + 90, y: 46, r: nodeRadius(n) });
    } else {
      const d = domainOfNode(n);
      (byCluster[d] || byCluster.geometry).push(n);
    }
  }

  const classOrder = { finding: 0, assumption: 1, experiment: 2, instrument: 3, dataset: 4, scene: 5 };
  for (const box of boxes) {
    const list = byCluster[box.id] || [];
    list.sort((a, b) => {
      const ca = classOrder[a.artifactClass] ?? 9;
      const cb = classOrder[b.artifactClass] ?? 9;
      if (ca !== cb) return ca - cb;
      return String(a.id).localeCompare(String(b.id));
    });
    const cols = box.id === "dynamics" ? 2 : 3;
    const rows = Math.max(1, Math.ceil(list.length / cols));
    const padX = 44;
    const padTop = 58;
    const padBot = 30;
    const stepX = cols > 1 ? (box.w - padX * 2) / (cols - 1) : 0;
    const stepY = rows > 1 ? (box.h - padTop - padBot) / (rows - 1) : 0;
    list.forEach((n, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const x = cols === 1 ? box.x + box.w / 2 : box.x + padX + c * stepX;
      const y = rows === 1 ? box.y + box.h / 2 : box.y + padTop + r * stepY;
      pos.set(n.id, { x, y, r: nodeRadius(n) });
    });
  }

  return { width, height, pos, guides: [], boxes };
}


/* Low 2: minimum pairwise node separation for a layout. Returns the smallest
 * gap between node boundaries (distance minus both radii) and the pair. A
 * negative gap means two node circles overlap.
 */
export function minNodeSeparation(layout) {
  const ids = Array.from(layout.pos.keys());
  let minGap = Infinity;
  let pair = null;
  let minCenterDistance = Infinity;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = layout.pos.get(ids[i]);
      const b = layout.pos.get(ids[j]);
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const gap = d - a.r - b.r;
      if (d < minCenterDistance) minCenterDistance = d;
      if (gap < minGap) {
        minGap = gap;
        pair = [ids[i], ids[j]];
      }
    }
  }
  return { minGap, minCenterDistance, pair, nodeCount: ids.length };
}

function layoutForStyle(style, graph) {
  if (style === "layered") return computeLayeredLayout(graph);
  if (style === "clusters") return computeClusterLayout(graph);
  return computeRadialLayout(graph);
}

function downloadJson(text, filename) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function edgePath(a, b, style) {
  if (!a || !b) return "";
  if (style === "layered") {
    const dx = Math.max(36, Math.abs(b.x - a.x) * 0.45);
    return "M " + a.x.toFixed(1) + " " + a.y.toFixed(1) +
      " C " + (a.x + dx).toFixed(1) + " " + a.y.toFixed(1) +
      ", " + (b.x - dx).toFixed(1) + " " + b.y.toFixed(1) +
      ", " + b.x.toFixed(1) + " " + b.y.toFixed(1);
  }
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const qx = mx - dy * 0.08;
  const qy = my + dx * 0.08;
  return "M " + a.x.toFixed(1) + " " + a.y.toFixed(1) +
    " Q " + qx.toFixed(1) + " " + qy.toFixed(1) +
    " " + b.x.toFixed(1) + " " + b.y.toFixed(1);
}

let cachedResearchIndex = null;
async function loadResearchIndex() {
  if (cachedResearchIndex) return cachedResearchIndex;
  const res = await fetch("/research-data/research-index.json", { cache: "no-store" });
  if (!res || !res.ok) {
    throw new Error("unable to load /research-data/research-index.json" + (res ? " (HTTP " + res.status + ")" : ""));
  }
  const idx = await res.json();
  indexArtifactsById(idx);
  cachedResearchIndex = idx;
  return idx;
}

export async function mountAtlasGraph(container, options = {}) {
  if (!container) return null;
  let graph = options.graph || null;
  if (!graph) {
    const res = await fetch(options.graphUrl || "/research-data/relationship-graph.json", { cache: "no-store" });
    if (!res || !res.ok) {
      container.textContent = "Unable to load relationship-graph.json.";
      return null;
    }
    graph = await res.json();
  }

  const nodeById = new Map();
  for (const n of graph.nodes || []) nodeById.set(n.id, n);

  const incidentByNode = new Map();
  for (const n of graph.nodes || []) incidentByNode.set(n.id, []);
  (graph.edges || []).forEach((e, idx) => {
    const rec = Object.assign({ _idx: idx }, e);
    if (incidentByNode.has(e.source)) incidentByNode.get(e.source).push(rec);
    if (incidentByNode.has(e.target)) incidentByNode.get(e.target).push(rec);
  });

  let currentStyle = options.initialStyle || "radial";
  let selectedNodeId = options.initialNodeId || "STUDY-001";
  let selectedEdgeIdx = null;

  container.textContent = "";
  const root = el("div", { className: "atlas-graph-shell", "data-atlas-style": currentStyle });

  // Toolbar
  const bar = el("div", { className: "atlas-toolbar" });
  const styleGroup = el("div", { className: "atlas-style-group", role: "group", "aria-label": "Failure Atlas graph layout" });
  const styleButtons = new Map();
  for (const st of ATLAS_STYLES) {
    const btn = el("button", {
      type: "button",
      className: "atlas-style-btn",
      "data-atlas-style-btn": st.id,
      "aria-pressed": st.id === currentStyle ? "true" : "false",
    }, st.label);
    btn.addEventListener("click", () => {
      currentStyle = st.id;
      root.setAttribute("data-atlas-style", currentStyle);
      for (const [id, b] of styleButtons.entries()) {
        b.setAttribute("aria-pressed", id === currentStyle ? "true" : "false");
      }
      renderSvg();
    });
    styleButtons.set(st.id, btn);
    styleGroup.appendChild(btn);
  }
  bar.appendChild(styleGroup);

  const statsEl = el("div", { className: "atlas-stats" },
    (graph.nodeCount || graph.nodes.length) + " nodes | " +
    (graph.edgeCount || graph.edges.length) + " edges | source: relationship-graph.json"
  );
  bar.appendChild(statsEl);

  const resetBtn = el("button", { type: "button", className: "atlas-reset-btn" }, "[ reset focus ]");
  resetBtn.addEventListener("click", () => {
    selectedNodeId = "STUDY-001";
    selectedEdgeIdx = null;
    applyHighlight();
    renderInspector();
  });
  bar.appendChild(resetBtn);
  root.appendChild(bar);

  // Legend
  const legend = el("div", { className: "atlas-legend", "aria-label": "Node and relation legend" });
  const legendItems = [
    ["study", "STUDY"],
    ["finding", "FINDING"],
    ["experiment", "EXP"],
    ["instrument", "INS"],
    ["dataset", "DATA"],
    ["assumption", "ASM"],
    ["scene", "SCN"],
  ];
  for (const [cls, lbl] of legendItems) {
    const chip = el("span", { className: "atlas-legend-chip atlas-chip-" + cls });
    chip.appendChild(el("span", { className: "atlas-dot atlas-dot-" + cls, "aria-hidden": "true" }));
    chip.appendChild(document.createTextNode(lbl));
    legend.appendChild(chip);
  }
  root.appendChild(legend);

  // Main split: SVG viewport + Inspector
  const grid = el("div", { className: "atlas-grid" });
  const stage = el("div", { className: "atlas-stage" });
  const inspector = el("aside", {
    className: "atlas-inspector",
    "aria-label": "Selected artifact inspector",
    "aria-live": "polite",
  });
  grid.appendChild(stage);
  grid.appendChild(inspector);
  root.appendChild(grid);
  container.appendChild(root);

  let svgNodeEls = new Map();
  let svgEdgeEls = [];

  function findInstrumentForNode(node) {
    const num = entryNumberOf(node);
    if (!num) return null;
    return nodeById.get("INS-0" + num) || null;
  }

  function findFindingForNode(node) {
    if (node.artifactClass === "finding") return node;
    const num = entryNumberOf(node);
    if (!num) return null;
    return nodeById.get("FINDING-" + num + "-001") || null;
  }

  function findExperimentForNode(node) {
    if (node.artifactClass === "experiment") return node;
    const num = entryNumberOf(node);
    if (!num) return null;
    return nodeById.get("EXP-" + num + "-001") || null;
  }

  function renderInspector() {
    inspector.textContent = "";

    if (selectedEdgeIdx !== null && graph.edges[selectedEdgeIdx]) {
      const e = graph.edges[selectedEdgeIdx];
      inspector.appendChild(el("p", { className: "atlas-insp-kicker" }, "RELATION EDGE"));
      inspector.appendChild(el("h3", { className: "atlas-insp-title" }, e.namespace + ":" + e.relation));
      inspector.appendChild(el("p", { className: "atlas-insp-desc" }, e.rationale || "Directed provenance relation."));
      const pair = el("div", { className: "atlas-insp-actions" });
      for (const id of [e.source, e.target]) {
        const b = el("button", { type: "button", className: "atlas-insp-jump" }, "Inspect " + id);
        b.addEventListener("click", () => selectNode(id));
        pair.appendChild(b);
      }
      inspector.appendChild(pair);
      return;
    }

    const node = nodeById.get(selectedNodeId);
    if (!node) {
      inspector.appendChild(el("p", { className: "atlas-insp-desc" }, "Click any node or edge in the SVG graph to inspect its portable ID, DataCite/namespaced relations, and reproduction links."));
      return;
    }

    const kicker = el("div", { className: "atlas-insp-kicker" });
    kicker.appendChild(el("strong", null, node.id));
    kicker.appendChild(el("span", { className: "research-badge" }, String(node.artifactClass || "artifact").toUpperCase()));
    if (node.outcome) {
      kicker.appendChild(el("span", { className: "research-badge finding-badge-" + node.outcome }, String(node.outcome).toUpperCase()));
    }
    inspector.appendChild(kicker);

    inspector.appendChild(el("h3", { className: "atlas-insp-title" }, node.title || node.id));

    const metaBits = [];
    if (node.entryNumber) metaBits.push("Entry " + node.entryNumber);
    if (node.group) metaBits.push("Group: " + node.group);
    if (metaBits.length) {
      inspector.appendChild(el("p", { className: "atlas-insp-meta" }, metaBits.join(" | ")));
    }

    // Action links
    const actions = el("div", { className: "atlas-insp-actions" });
    const ins = findInstrumentForNode(node);
    if (ins && ins.url) {
      actions.appendChild(applyThemeToDynamicLink(el("a", { className: "atlas-insp-link", href: ins.url }, "Open Instrument")));
    }
    const finding = findFindingForNode(node);
    if (finding && finding.url) {
      actions.appendChild(applyThemeToDynamicLink(el("a", { className: "atlas-insp-link", href: finding.url }, "Jump to Finding")));
    }
    const exp = findExperimentForNode(node);
    if (exp && exp.url) {
      actions.appendChild(applyThemeToDynamicLink(el("a", { className: "atlas-insp-link", href: exp.url }, "Reproduce Locally")));
    }
    const exportBtn = el("button", { type: "button", className: "atlas-insp-jump" }, "[ Export InvenioRDM JSON ]");
    const exportStatus = el("p", { className: "atlas-insp-export-status", role: "status", "aria-live": "polite", "data-export-status": node.id });
    exportBtn.addEventListener("click", async () => {
      // B3: shared exporter; full artifact from research-index.json + all graph edges.
      exportStatus.textContent = "";
      exportStatus.className = "atlas-insp-export-status";
      try {
        const index = await loadResearchIndex();
        const record = exportArtifactRecord(node.id, index, graph);
        downloadJson(JSON.stringify(record, null, 2) + "\n", node.id.toLowerCase() + "-invenio.json");
        exportStatus.textContent = "Exported " + node.id + " InvenioRDM metadata from research-index.json.";
      } catch (err) {
        exportStatus.className = "atlas-insp-export-status finding-verify-mismatch";
        exportStatus.textContent = "EXPORT ERROR: " + String(err && err.message ? err.message : err);
      }
    });
    actions.appendChild(exportBtn);
    inspector.appendChild(actions);
    inspector.appendChild(exportStatus);

    // Incident relations
    const incident = incidentByNode.get(node.id) || [];
    inspector.appendChild(el("h4", { className: "atlas-insp-sub" }, "Incident Relations (" + incident.length + ")"));
    const relList = el("ul", { className: "atlas-rel-list" });
    const shown = incident.slice(0, 14);
    for (const r of shown) {
      const li = el("li");
      const outgoing = r.source === node.id;
      const otherId = outgoing ? r.target : r.source;
      const dir = outgoing ? "->" : "<-";
      const badge = el("span", {
        className: "atlas-rel-tag atlas-rel-" + (r.namespace === "datacite" ? "datacite" : "sci"),
      }, r.namespace + ":" + r.relation);
      li.appendChild(badge);
      li.appendChild(document.createTextNode(" " + dir + " "));
      const jump = el("button", { type: "button", className: "atlas-rel-node" }, otherId);
      jump.addEventListener("click", () => selectNode(otherId));
      li.appendChild(jump);
      relList.appendChild(li);
    }
    if (incident.length > shown.length) {
      relList.appendChild(el("li", { className: "atlas-rel-more" }, "+ " + (incident.length - shown.length) + " more relations"));
    }
    inspector.appendChild(relList);
  }

  function applyHighlight() {
    const activeNodes = new Set();
    const activeEdges = new Set();

    if (selectedEdgeIdx !== null && graph.edges[selectedEdgeIdx]) {
      const e = graph.edges[selectedEdgeIdx];
      activeEdges.add(selectedEdgeIdx);
      activeNodes.add(e.source);
      activeNodes.add(e.target);
    } else if (selectedNodeId && nodeById.has(selectedNodeId)) {
      activeNodes.add(selectedNodeId);
      const incident = incidentByNode.get(selectedNodeId) || [];
      for (const r of incident) {
        activeEdges.add(r._idx);
        activeNodes.add(r.source);
        activeNodes.add(r.target);
      }
    }

    const hasFocus = activeNodes.size > 0;
    for (const [id, g] of svgNodeEls.entries()) {
      const isSelected = id === selectedNodeId && selectedEdgeIdx === null;
      const isConnected = activeNodes.has(id);
      g.classList.toggle("is-selected", isSelected);
      g.classList.toggle("is-connected", isConnected);
      g.classList.toggle("is-dim", hasFocus && !isConnected);
    }
    svgEdgeEls.forEach((pathEl, idx) => {
      const isHot = activeEdges.has(idx);
      pathEl.classList.toggle("is-hot", isHot);
      pathEl.classList.toggle("is-dim", hasFocus && !isHot);
    });
  }

  function selectNode(id) {
    selectedNodeId = id;
    selectedEdgeIdx = null;
    applyHighlight();
    renderInspector();
  }

  function selectEdge(idx) {
    selectedEdgeIdx = idx;
    applyHighlight();
    renderInspector();
  }

  function renderSvg() {
    stage.textContent = "";
    svgNodeEls = new Map();
    svgEdgeEls = [];

    const layout = layoutForStyle(currentStyle, graph);
    const svg = svgEl("svg", {
      class: "atlas-svg",
      viewBox: "0 0 " + layout.width + " " + layout.height,
      role: "group",
      "aria-label": "Mathematical Failure Atlas relationship graph (" + currentStyle + " layout)",
    });

    // Background guides or cluster boxes
    const guideLayer = svgEl("g", { class: "atlas-guides" });
    for (const g of layout.guides) {
      if (g.type === "circle") {
        guideLayer.appendChild(svgEl("circle", {
          class: "atlas-guide-ring",
          cx: g.cx,
          cy: g.cy,
          r: g.r,
        }));
        guideLayer.appendChild(svgEl("text", {
          class: "atlas-guide-label",
          x: g.cx,
          y: g.cy - g.r - 4,
          "text-anchor": "middle",
        }, g.label));
      } else if (g.type === "column") {
        guideLayer.appendChild(svgEl("line", {
          class: "atlas-guide-col",
          x1: g.x,
          y1: g.y1,
          x2: g.x,
          y2: g.y2,
        }));
        guideLayer.appendChild(svgEl("text", {
          class: "atlas-guide-label",
          x: g.x,
          y: 26,
          "text-anchor": "middle",
        }, g.label));
      }
    }
    for (const b of layout.boxes) {
      guideLayer.appendChild(svgEl("rect", {
        class: "atlas-cluster-box atlas-cluster-" + b.id,
        x: b.x,
        y: b.y,
        width: b.w,
        height: b.h,
      }));
      guideLayer.appendChild(svgEl("text", {
        class: "atlas-cluster-title",
        x: b.x + 12,
        y: b.y + 22,
      }, b.title));
    }
    svg.appendChild(guideLayer);

    // Edges layer
    const edgeLayer = svgEl("g", { class: "atlas-edges" });
    (graph.edges || []).forEach((e, idx) => {
      const a = layout.pos.get(e.source);
      const b = layout.pos.get(e.target);
      if (!a || !b) return;
      const p = svgEl("path", {
        class: "atlas-edge atlas-edge-" + e.relation + (e.namespace === "fractals-sci" ? " atlas-edge-sci" : " atlas-edge-datacite"),
        d: edgePath(a, b, currentStyle),
        "data-edge-idx": idx,
        "data-relation": e.namespace + ":" + e.relation,
      });
      p.appendChild(svgEl("title", null, e.source + " --[" + e.namespace + ":" + e.relation + "]--> " + e.target));
      p.addEventListener("click", (ev) => {
        ev.stopPropagation();
        selectEdge(idx);
      });
      edgeLayer.appendChild(p);
      svgEdgeEls[idx] = p;
    });
    svg.appendChild(edgeLayer);

    // Nodes layer
    const nodeLayer = svgEl("g", { class: "atlas-nodes" });
    for (const n of graph.nodes || []) {
      const pt = layout.pos.get(n.id);
      if (!pt) continue;
      const g = svgEl("g", {
        class: "atlas-node atlas-node-" + (n.artifactClass || "artifact") + (n.outcome ? " atlas-outcome-" + n.outcome : ""),
        transform: "translate(" + pt.x.toFixed(1) + "," + pt.y.toFixed(1) + ")",
        tabindex: "0",
        role: "button",
        "data-node-id": n.id,
        "aria-label": n.id + " (" + n.artifactClass + "): " + (n.title || n.id) + (shortLabel(n) !== n.id ? " [" + shortLabel(n) + "]" : ""),
      });
      g.appendChild(svgEl("circle", { class: "atlas-node-dot", r: pt.r }));
      g.appendChild(svgEl("text", {
        class: "atlas-node-label",
        y: pt.r + 11,
        "text-anchor": "middle",
      }, shortLabel(n)));
      g.appendChild(svgEl("title", null, n.id + ": " + (n.title || n.id)));
      g.addEventListener("click", () => selectNode(n.id));
      g.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          selectNode(n.id);
        }
      });
      nodeLayer.appendChild(g);
      svgNodeEls.set(n.id, g);
    }
    svg.appendChild(nodeLayer);

    stage.appendChild(svg);
    applyHighlight();
  }

  renderSvg();
  renderInspector();

  return {
    setStyle(style) {
      if (!ATLAS_STYLES.some((s) => s.id === style)) return;
      currentStyle = style;
      root.setAttribute("data-atlas-style", currentStyle);
      for (const [id, b] of styleButtons.entries()) {
        b.setAttribute("aria-pressed", id === currentStyle ? "true" : "false");
      }
      renderSvg();
    },
    selectNode,
    getState() {
      return { style: currentStyle, selectedNodeId, selectedEdgeIdx };
    },
  };
}

export function renderAtlasDatasetCard(mountEl) {
  if (!mountEl) return;
  const pkg = ATLAS_DATASET_PACKAGE;
  mountEl.replaceChildren();
  const wrap = el("div", { className: "atlas-dataset-inner", "data-dataset-id": pkg.id, "data-dataset-version": pkg.version });
  wrap.appendChild(el("p", { className: "research-note" }, pkg.summary));

  const counts = el("div", { className: "atlas-dataset-counts" });
  counts.appendChild(el("span", { className: "atlas-dataset-pill" }, "Entries: " + pkg.entryCount + " / 14"));
  counts.appendChild(el("span", { className: "atlas-dataset-pill" }, "Total rows: " + pkg.totalRows));
  counts.appendChild(el("span", { className: "atlas-dataset-pill atlas-pill-pos" }, "Positive: " + pkg.outcomeCounts.positive));
  counts.appendChild(el("span", { className: "atlas-dataset-pill atlas-pill-neg" }, "Negative: " + pkg.outcomeCounts.negative));
  counts.appendChild(el("span", { className: "atlas-dataset-pill atlas-pill-unres" }, "Unresolved: " + pkg.outcomeCounts.unresolved));
  wrap.appendChild(counts);
  wrap.appendChild(el("p", { className: "research-note atlas-dataset-separation", "data-atlas-separation": pkg.id },
    "These are classification-label totals across 14 entries. Each row in atlas-v1.0.0.json and atlas-v1.0.0.csv names its own eventType and records eventPresent separately from numericalFailure, methodStatus, unresolvedReference, and isControl. Positive does not always mean an error, so these totals are not a pooled error rate. metricNullReason explains every null metric, and sampleFlags keeps the raw sample-level flags visible."
  ));

  const links = el("div", { className: "atlas-dataset-links" });
  for (let i = 0; i < pkg.packageFiles.length; i++) {
    const f = pkg.packageFiles[i];
    const a = el("a", { href: f.href, download: f.name, className: "atlas-dataset-link" }, "[ " + f.name + " ]");
    links.appendChild(a);
  }
  wrap.appendChild(links);

  const meta = el("p", { className: "research-note atlas-dataset-meta" },
    "SHA256SUMS.txt digest: " + pkg.manifestSha256 +
    " | Concept DOI: " + PLATFORM_METADATA.conceptDoi +
    " | Baseline software DOI: " + PLATFORM_METADATA.baselineVersionDoi +
    " | Zenodo dataset metadata sidecar staged locally for future Zenodo Dataset DOI."
  );
  wrap.appendChild(meta);
  mountEl.appendChild(wrap);
}
