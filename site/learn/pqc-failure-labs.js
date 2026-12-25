/* v2.1.0 Interactive PQC Failure Labs controller (/learn/pqc).
 * Canvas 2D renderers for the toy models in pqc-failure-labs-model.js.
 * Safe DOM APIs only: createElement, textContent, replaceChildren.
 * Zero storage: no localStorage, sessionStorage, or cookies. No network
 * beyond same-origin static modules. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import * as Model from "./pqc-failure-labs-model.js";
import { encodeRecipeToUrlParam } from "../fractals/research/custom-runner-core.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const COLORS = {
  oracle: "#39ff6a",
  cloud: "#7fb3ff",
  cloudFill: "rgba(90, 140, 230, 0.22)",
  divergence: "#ffb000",
  fail: "#ff3b3b",
  ok: "#39ff6a",
  axis: "rgba(200, 200, 200, 0.35)",
  text: "#d8d8d8",
  gold: "#ffd24a",
  bg: "#050505",
};

export const LAB_RECIPES = Object.freeze({
  "entry-07": Object.freeze({ kernel: "entry-07", label: "PQC Failure Lab 1: LWE decoding toy", params: Object.freeze({ skew: 6, sigma: 0.3, samples: 64, seed: 7 }) }),
  "entry-11": Object.freeze({ kernel: "entry-11", label: "PQC Failure Lab 3: HQC bit flipping toy", params: Object.freeze({ n: 15, errorWeight: 2, maxIterations: 10, samples: 64, seed: 7 }) }),
  "entry-13": Object.freeze({ kernel: "entry-13", label: "PQC Failure Lab 4: Richelot splitting toy", params: Object.freeze({ delta: 0.15, steps: 8, samples: 32, seed: 7 }) }),
});

/* Live share-link format of the Custom Recipe Runner on /research:
 * /research?recipe=<base64url canonical JSON>#customRunnerSection.
 * /labs?recipe=<same param> forwards to that URL (see labs.js). */
export function recipeShareHref(kernel, viaLabs) {
  const param = encodeRecipeToUrlParam(LAB_RECIPES[kernel]);
  const q = "?recipe=" + encodeURIComponent(param);
  return viaLabs ? "/labs" + q : "/research" + q + "#customRunnerSection";
}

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

function reducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(200, Math.round(rect.width || canvas.clientWidth || 320));
  const cssH = Math.max(160, Math.round(rect.height || cssW * 0.72));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, cssW, cssH);
  return { ctx, w: cssW, h: cssH };
}

function pct(x) {
  return (100 * x).toFixed(1) + "%";
}

function fmt(x, digits) {
  return Number(x).toFixed(digits === undefined ? 3 : digits);
}

/* ----------------------------- Lab 1 ----------------------------- */

function createLab1(panel) {
  const canvas = panel.querySelector("canvas");
  const dInput = panel.querySelector("[data-lab1-d]");
  const dOut = panel.querySelector("[data-lab1-d-out]");
  const bug = panel.querySelector("[data-lab1-bug]");
  const stats = panel.querySelector("[data-lab1-stats]");
  const link = panel.querySelector("[data-recipe-link]");
  if (link) link.href = recipeShareHref("entry-07", true);
  let shown = 0;
  let cloud = null;
  let key = "";

  function currentKey() {
    return dInput.value + "|" + (bug.checked ? 1 : 0);
  }

  function recompute() {
    key = currentKey();
    cloud = Model.lab1SampleCloud({ d: Number(dInput.value), offByOne: bug.checked, count: 360, seed: 7 });
    shown = reducedMotion() ? cloud.count : 0;
    dOut.textContent = String(cloud.d);
    bug.setAttribute("aria-pressed", bug.checked ? "true" : "false");
  }

  function draw() {
    if (!cloud || currentKey() !== key) recompute();
    const { ctx, w, h } = setupCanvas(canvas);
    const q = cloud.q;
    const pad = 26;
    const size = Math.min(w - pad * 2, h - pad * 2);
    const ox = (w - size) / 2;
    const oy = (h - size) / 2;
    const X = (v) => ox + (v / q) * size;
    const Y = (v) => oy + size - (v / q) * size;

    // Implementation / compressed path: shaded cells of the compression grid.
    const step = cloud.step;
    ctx.fillStyle = COLORS.cloudFill;
    for (let a = 0; a < q; a += step) {
      for (let b = 0; b < q; b += step) {
        const ca = a + step / 2;
        const cb = b + step / 2;
        const ok = Model.lab1CompressedDecode(ca % q, cloud.d, q, cloud.offByOne) === cloud.m1 &&
          Model.lab1CompressedDecode(cb % q, cloud.d, q, cloud.offByOne) === cloud.m2;
        if (ok) ctx.fillRect(X(a), Y(Math.min(q, b + step)), (step / q) * size, (step / q) * size);
      }
    }
    // Compression grid lines (implementation lattice of quantization bins).
    ctx.strokeStyle = "rgba(127, 179, 255, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let a = 0; a <= q + 1e-9; a += step) {
      ctx.moveTo(X(a), Y(0));
      ctx.lineTo(X(a), Y(q));
      ctx.moveTo(X(0), Y(a));
      ctx.lineTo(X(q), Y(a));
    }
    ctx.stroke();

    // Exact oracle: crisp wireframe Voronoi cell of the planted message.
    const lo = cloud.m1 * q / 2 - q / 4;
    const hi = cloud.m1 * q / 2 + q / 4;
    const lo2 = cloud.m2 * q / 2 - q / 4;
    const hi2 = cloud.m2 * q / 2 + q / 4;
    ctx.strokeStyle = COLORS.oracle;
    ctx.lineWidth = 2;
    ctx.strokeRect(X(lo), Y(hi2), X(hi) - X(lo), Y(lo2) - Y(hi2));

    // Divergence zone: exact-safe area that the compressed path decodes differently.
    const b1 = Model.lab1Boundaries(cloud.d, cloud.offByOne);
    const implLo1 = cloud.m1 * q / 2 + b1.implLo - 0.5;
    const implHi1 = cloud.m1 * q / 2 + b1.implHi + 0.5;
    const implLo2 = cloud.m2 * q / 2 + b1.implLo - 0.5;
    const implHi2 = cloud.m2 * q / 2 + b1.implHi + 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.rect(X(lo), Y(hi2), X(hi) - X(lo), Y(lo2) - Y(hi2));
    ctx.clip();
    ctx.fillStyle = "rgba(255, 59, 59, 0.28)";
    ctx.fillRect(X(lo), Y(hi2), X(hi) - X(lo), Y(lo2) - Y(hi2));
    ctx.clearRect(X(Math.max(lo, implLo1)), Y(Math.min(hi2, implHi2)), X(Math.min(hi, implHi1)) - X(Math.max(lo, implLo1)), Y(Math.max(lo2, implLo2)) - Y(Math.min(hi2, implHi2)));
    ctx.restore();
    ctx.strokeStyle = COLORS.divergence;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(X(implLo1), Y(implHi2), X(implHi1) - X(implLo1), Y(implLo2) - Y(implHi2));
    ctx.setLineDash([]);

    // Live noisy ciphertext dots raining down.
    const n = Math.min(shown, cloud.count);
    let liveFail = 0;
    for (let i = 0; i < n; i++) {
      const p = cloud.points[i];
      if (p.mismatch) liveFail++;
      const age = n - i;
      const fall = reducedMotion() ? 0 : Math.max(0, 1 - age / 12) * 40;
      ctx.beginPath();
      ctx.arc(X(p.v1), Y(p.v2) - fall, p.mismatch ? 3.2 : 2.2, 0, Math.PI * 2);
      if (p.mismatch) {
        ctx.fillStyle = age < 10 && !reducedMotion() && age % 2 === 0 ? "#ffd0d0" : COLORS.fail;
      } else {
        ctx.fillStyle = COLORS.ok;
      }
      ctx.fill();
    }
    ctx.fillStyle = COLORS.text;
    ctx.font = "11px monospace";
    ctx.fillText("coeff 1 ->", ox, oy + size + 16);
    ctx.save();
    ctx.translate(ox - 10, oy + size);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("coeff 2 ->", 0, 0);
    ctx.restore();

    const liveRate = n ? liveFail / n : 0;
    stats.textContent = "Toy q = " + q + ", d = " + cloud.d + ", compression step q/2^d = " + fmt(step, 2) +
      ". Off-by-one bug: " + (cloud.offByOne ? "ON" : "OFF") +
      ". Decryption failures (compressed path disagrees with exact oracle): " + liveFail + " / " + n +
      " = " + pct(liveRate) + ". Full seeded sample: " + pct(cloud.failureRate) + " of " + cloud.count + ".";
    canvas.setAttribute("aria-label", "Lab 1 canvas. Compression bit depth " + cloud.d + ". Decryption failure rate " + pct(cloud.failureRate) + ".");
  }

  function tick() {
    if (!panel.hidden && cloud && shown < cloud.count) {
      shown = Math.min(cloud.count, shown + 3);
      draw();
    } else if (!panel.hidden && cloud) {
      // keep flashing recent mismatches briefly
      if (!reducedMotion() && flashFrames > 0) {
        flashFrames--;
        draw();
      }
    }
  }
  let flashFrames = 0;

  dInput.addEventListener("input", () => { recompute(); flashFrames = 20; draw(); });
  bug.addEventListener("change", () => { recompute(); flashFrames = 20; draw(); });
  recompute();
  return { draw, tick, id: "lab1" };
}

/* ----------------------------- Lab 2 ----------------------------- */

function createLab2(panel) {
  const canvas = panel.querySelector("canvas");
  const toggle = panel.querySelector("[data-lab2-rejection]");
  const nInput = panel.querySelector("[data-lab2-n]");
  const nOut = panel.querySelector("[data-lab2-n-out]");
  const stats = panel.querySelector("[data-lab2-stats]");
  let rejection = true;
  let cloud = null;
  let shown = 0;
  let key = "";

  function currentKey() {
    return (rejection ? 1 : 0) + "|" + nInput.value;
  }

  function recompute() {
    key = currentKey();
    cloud = Model.lab2SignatureCloud({ rejection, n: Number(nInput.value), seed: 7 });
    shown = reducedMotion() ? cloud.points.length : 0;
    nOut.textContent = String(cloud.n);
    toggle.setAttribute("aria-pressed", rejection ? "true" : "false");
    toggle.textContent = "Rejection Loop: " + (rejection ? "ON" : "OFF");
  }

  function draw() {
    if (!cloud || currentKey() !== key) recompute();
    const { ctx, w, h } = setupCanvas(canvas);
    const pad = 22;
    const size = Math.min(w - pad * 2, h - pad * 2);
    const cx0 = w / 2;
    const cy0 = h / 2;
    const scale = (size / 2) / (cloud.gamma * 1.08);
    const X = (x) => cx0 + x * scale;
    const Y = (y) => cy0 - y * scale;

    // Outer sampling box (shaded implementation region).
    ctx.fillStyle = COLORS.cloudFill;
    ctx.fillRect(X(-cloud.gamma), Y(cloud.gamma), 2 * cloud.gamma * scale, 2 * cloud.gamma * scale);
    ctx.strokeStyle = "rgba(127, 179, 255, 0.6)";
    ctx.lineWidth = 1;
    ctx.strokeRect(X(-cloud.gamma), Y(cloud.gamma), 2 * cloud.gamma * scale, 2 * cloud.gamma * scale);

    // Axes.
    ctx.strokeStyle = COLORS.axis;
    ctx.beginPath();
    ctx.moveTo(X(-cloud.gamma), Y(0));
    ctx.lineTo(X(cloud.gamma), Y(0));
    ctx.moveTo(X(0), Y(-cloud.gamma));
    ctx.lineTo(X(0), Y(cloud.gamma));
    ctx.stroke();

    // Exact oracle: centered safe box, crisp wireframe.
    ctx.strokeStyle = COLORS.oracle;
    ctx.lineWidth = 2;
    ctx.strokeRect(X(-cloud.bound), Y(cloud.bound), 2 * cloud.bound * scale, 2 * cloud.bound * scale);

    // Live signature cloud (challenge-aligned u = c z).
    const n = Math.min(shown, cloud.points.length);
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      const p = cloud.points[i];
      sx += p.x;
      sy += p.y;
      ctx.fillStyle = cloud.rejection ? "rgba(127, 179, 255, 0.85)" : "rgba(255, 176, 0, 0.85)";
      ctx.fillRect(X(p.x) - 1.6, Y(p.y) - 1.6, 3.2, 3.2);
    }

    // Hidden secret vector s.
    const s = cloud.secret;
    ctx.strokeStyle = COLORS.divergence;
    ctx.fillStyle = COLORS.divergence;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0));
    ctx.lineTo(X(s[0]), Y(s[1]));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(X(s[0]), Y(s[1]), 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = "11px monospace";
    ctx.fillText("s", X(s[0]) + 7, Y(s[1]) - 6);

    // Live centroid drift arrow.
    if (n > 0) {
      const mx = sx / n;
      const my = sy / n;
      ctx.strokeStyle = cloud.rejection ? COLORS.oracle : COLORS.fail;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(X(0), Y(0));
      ctx.lineTo(X(mx), Y(my));
      ctx.stroke();
      const ang = Math.atan2(Y(my) - Y(0), X(mx) - X(0));
      const len = Math.hypot(X(mx) - X(0), Y(my) - Y(0));
      if (len > 4) {
        ctx.beginPath();
        ctx.moveTo(X(mx), Y(my));
        ctx.lineTo(X(mx) - 9 * Math.cos(ang - 0.4), Y(my) - 9 * Math.sin(ang - 0.4));
        ctx.lineTo(X(mx) - 9 * Math.cos(ang + 0.4), Y(my) - 9 * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(X(mx), Y(my), 3.5, 0, Math.PI * 2);
      ctx.fill();
      const drift = Math.hypot(mx, my);
      stats.textContent = "Toy parameters: gamma = " + cloud.gamma + ", beta = " + cloud.beta +
        ", secret s = (" + s[0] + ", " + s[1] + "). Rejection Loop: " + (cloud.rejection ? "ON" : "OFF") +
        ". Signatures shown: " + n + " / " + cloud.n +
        ". Centroid drift |" + "mean(u)| = " + fmt(drift) +
        " (component toward s: " + fmt((mx * s[0] + my * s[1]) / Math.hypot(s[0], s[1])) + ")" +
        ". Acceptance rate: " + pct(cloud.acceptanceRate) + ".";
    }
    canvas.setAttribute("aria-label", "Lab 2 canvas. Rejection loop " + (cloud.rejection ? "on" : "off") + ". Centroid drift " + fmt(cloud.drift) + ".");
  }

  function tick() {
    if (!panel.hidden && cloud && shown < cloud.points.length) {
      shown = Math.min(cloud.points.length, shown + Math.max(1, Math.ceil(cloud.points.length / 60)));
      draw();
    }
  }

  toggle.addEventListener("click", () => { rejection = !rejection; recompute(); draw(); });
  nInput.addEventListener("input", () => { recompute(); draw(); });
  recompute();
  return { draw, tick, id: "lab2" };
}

/* ----------------------------- mount ----------------------------- */

export function mountPqcFailureLabs() {
  const root = document.getElementById("demo");
  if (!root) return null;
  const panels = Array.from(root.querySelectorAll("[data-lab-panel]"));
  const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
  const labs = [];
  for (const p of panels) {
    const kind = p.getAttribute("data-lab-panel");
    if (kind === "lab1") labs.push(createLab1(p));
    else if (kind === "lab2") labs.push(createLab2(p));
  }

  function selectTab(idx, focus) {
    tabs.forEach((t, i) => {
      const on = i === idx;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute("aria-controls"));
      if (panel) panel.hidden = !on;
    });
    if (focus && tabs[idx]) tabs[idx].focus();
    labs.forEach((l) => l.draw());
  }

  tabs.forEach((t, i) => {
    t.addEventListener("click", () => selectTab(i, false));
    t.addEventListener("keydown", (ev) => {
      let next = null;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") next = (i + 1) % tabs.length;
      else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") next = (i - 1 + tabs.length) % tabs.length;
      else if (ev.key === "Home") next = 0;
      else if (ev.key === "End") next = tabs.length - 1;
      if (next !== null) {
        ev.preventDefault();
        selectTab(next, true);
      }
    });
  });
  if (tabs.length) selectTab(Math.max(0, tabs.findIndex((t) => t.getAttribute("aria-selected") === "true")), false);

  let raf = 0;
  function loop() {
    labs.forEach((l) => l.tick());
    raf = requestAnimationFrame(loop);
  }
  if (typeof requestAnimationFrame === "function") raf = requestAnimationFrame(loop);
  window.addEventListener("resize", () => labs.forEach((l) => l.draw()));
  window.addEventListener("pagehide", () => { if (raf) cancelAnimationFrame(raf); });

  window.fractalsPqcFailureLabs = {
    selectTab: (i) => selectTab(i, false),
    redraw: () => labs.forEach((l) => l.draw()),
    labCount: () => labs.length,
  };
  return window.fractalsPqcFailureLabs;
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountPqcFailureLabs, { once: true });
  else mountPqcFailureLabs();
}

export { SVG_NS };
