/* Inline SVG math lineage map for the fractals.desync.us index.
 * Pure SVG from registry lineage metadata. No external libraries.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import {
  fractals,
  LINEAGE_BANDS,
  LINEAGE_EDGES,
  LINEAGE_NODE,
  LINEAGE_NODES,
  LINEAGE_VIEW,
} from "./registry.js?v=29";

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULT_LEGEND = "Hover or focus a node to read why connected entries relate.";

const byIndex = (index) => fractals.find((f) => f.index === index) || null;

function svgEl(name, attrs) {
  const el = document.createElementNS(SVG_NS, name);
  if (attrs) {
    Object.keys(attrs).forEach((k) => el.setAttribute(k, attrs[k]));
  }
  return el;
}

function nodeBox(index) {
  const n = LINEAGE_NODES[index];
  const w = LINEAGE_NODE.w;
  const h = LINEAGE_NODE.h;
  return {
    x: n.x, y: n.y, w, h,
    l: n.x, r: n.x + w, t: n.y, b: n.y + h,
    cx: n.x + w / 2, cy: n.y + h / 2,
  };
}

function edgeTracks(a, b) {
  const fa = byIndex(a);
  const fb = byIndex(b);
  if (!fa || !fb) return "cross";
  return fa.track === fb.track ? fa.track : "cross";
}

function edgePath(edge) {
  const A = nodeBox(edge.a);
  const B = nodeBox(edge.b);
  if (edge.route === "h") {
    const y = A.cy;
    const leftFirst = A.cx < B.cx;
    return "M " + (leftFirst ? A.r : A.l) + " " + y + " L " + (leftFirst ? B.l : B.r) + " " + y;
  }
  if (edge.route === "v") {
    const x = A.cx;
    const topFirst = A.cy < B.cy;
    return "M " + x + " " + (topFirst ? A.b : A.t) + " L " + x + " " + (topFirst ? B.t : B.b);
  }
  if (edge.route === "bridge-01-10") {
    return "M " + A.r + " " + (A.cy + 10) +
      " L 248 " + (A.cy + 10) +
      " L 248 200 L 500 200 L 500 " + B.cy +
      " L " + B.l + " " + B.cy;
  }
  if (edge.route === "bridge-09-07") {
    return "M " + A.r + " " + A.cy +
      " L 748 " + A.cy +
      " L 748 430 L " + B.cx + " 430 L " + B.cx + " " + B.t;
  }
  return "M " + A.cx + " " + A.cy + " L " + B.cx + " " + B.cy;
}

function connectedWhy(index) {
  return LINEAGE_EDGES.filter((e) => e.a === index || e.b === index).map((e) => {
    const other = e.a === index ? e.b : e.a;
    return index + " -> " + other + ": " + e.why;
  });
}

export function renderLineageMap(host, legendEl) {
  if (!host) return null;
  host.replaceChildren();
  const svg = svgEl("svg", {
    class: "lineage-map",
    viewBox: "0 0 " + LINEAGE_VIEW.w + " " + LINEAGE_VIEW.h,
    role: "img",
    "aria-label": "Math lineage map of entries 01 through 14",
  });
  svg.dataset.track = "all";

  const bands = svgEl("g", { class: "lineage-bands" });
  LINEAGE_BANDS.forEach((band) => {
    const t = svgEl("text", {
      class: "lineage-band",
      x: String(band.x),
      y: String(band.y),
    });
    t.textContent = band.label;
    bands.appendChild(t);
  });
  svg.appendChild(bands);

  const edges = svgEl("g", { class: "lineage-edges" });
  LINEAGE_EDGES.forEach((edge, i) => {
    const path = svgEl("path", {
      class: "lineage-edge" + (edge.route.indexOf("bridge") === 0 ? " is-bridge" : ""),
      d: edgePath(edge),
      "data-a": edge.a,
      "data-b": edge.b,
      "data-tracks": edgeTracks(edge.a, edge.b),
      "data-edge": String(i),
    });
    const title = svgEl("title");
    title.textContent = edge.a + " -> " + edge.b + ": " + edge.why;
    path.appendChild(title);
    edges.appendChild(path);
  });
  svg.appendChild(edges);

  const nodes = svgEl("g", { class: "lineage-nodes" });
  fractals.forEach((f) => {
    const pos = LINEAGE_NODES[f.index];
    if (!pos) return;
    const a = svgEl("a", {
      class: "lineage-node",
      href: "/" + f.slug,
      "data-link": "",
      "data-slug": f.slug,
      "data-index": f.index,
      "data-track": f.track,
    });
    a.setAttribute("aria-label", f.index + " " + f.title + ", open interactive fractal");
    const rect = svgEl("rect", {
      class: "lineage-card",
      x: String(pos.x),
      y: String(pos.y),
      width: String(LINEAGE_NODE.w),
      height: String(LINEAGE_NODE.h),
    });
    const idx = svgEl("text", {
      class: "lineage-index",
      x: String(pos.x + 12),
      y: String(pos.y + 21),
    });
    idx.textContent = f.index;
    const label = svgEl("text", {
      class: "lineage-title",
      x: String(pos.x + 12),
      y: String(pos.y + 38),
    });
    label.textContent = pos.short;
    const tip = svgEl("title");
    tip.textContent = f.index + " " + pos.short + ". " + connectedWhy(f.index).join(" ");
    a.appendChild(rect);
    a.appendChild(idx);
    a.appendChild(label);
    a.appendChild(tip);
    nodes.appendChild(a);
  });
  svg.appendChild(nodes);
  host.appendChild(svg);

  const setLegend = (text) => {
    if (legendEl) legendEl.textContent = text || DEFAULT_LEGEND;
  };
  const clearHot = () => {
    svg.classList.remove("is-focusing");
    svg.querySelectorAll(".is-hot").forEach((el) => el.classList.remove("is-hot"));
    setLegend(DEFAULT_LEGEND);
  };
  const hotNode = (index) => {
    svg.classList.add("is-focusing");
    svg.querySelectorAll(".lineage-edge").forEach((edge) => {
      const on = edge.dataset.a === index || edge.dataset.b === index;
      edge.classList.toggle("is-hot", on);
    });
    const node = svg.querySelector('.lineage-node[data-index="' + index + '"]');
    if (node) node.classList.add("is-hot");
    const lines = connectedWhy(index);
    setLegend(lines.length ? lines[0] : DEFAULT_LEGEND);
  };

  svg.addEventListener("pointerover", (e) => {
    const node = e.target.closest(".lineage-node");
    if (node) hotNode(node.dataset.index);
  });
  svg.addEventListener("pointerout", (e) => {
    const next = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(".lineage-node");
    if (!next) clearHot();
  });
  svg.addEventListener("focusin", (e) => {
    const node = e.target.closest(".lineage-node");
    if (node) hotNode(node.dataset.index);
  });
  svg.addEventListener("focusout", (e) => {
    const next = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(".lineage-node");
    if (!next) clearHot();
  });

  setLegend(DEFAULT_LEGEND);
  return svg;
}

export function setLineageTrack(svg, track) {
  if (!svg) return;
  svg.dataset.track = track || "all";
}

export function lineageNodes(root) {
  return Array.from((root || document).querySelectorAll(".lineage-node"));
}

export function lineageNodeFor(slug, root) {
  return (root || document).querySelector('.lineage-node[data-slug="' + CSS.escape(slug) + '"]');
}
