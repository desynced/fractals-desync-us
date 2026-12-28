/* v2.1.1 Interactive PQC Failure Labs controller (/learn/pqc).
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
  "entry-14": Object.freeze({ kernel: "entry-14", label: "PQC Failure Lab 5: UOV oil subspace toy", params: Object.freeze({ vinegarDim: 4, oilDim: 4, whip: 0.5, samples: 32, seed: 7 }) }),
});

/* Live share-link format of the Custom Recipe Runner on /research:
 * /research?recipe=<base64url canonical JSON>#customRunnerSection.
 * /labs?recipe=<same param> forwards to that URL (see labs.js). */
export function recipeShareHref(kernel, viaLabs, recipe) {
  const param = encodeRecipeToUrlParam(recipe || LAB_RECIPES[kernel]);
  const enc = encodeURIComponent(param);
  return viaLabs ? "/labs#recipe=" + enc : "/research#customRunnerSection&recipe=" + enc;
}

/* Live share recipes: map the lab's current slider and flaw state onto the
 * matching Custom Recipe Runner kernel so a shared link reproduces the state
 * on screen. Toy educational parameters only. */
function baseRecipe(kernel) {
  const r = LAB_RECIPES[kernel];
  return { kernel: r.kernel, label: r.label, params: Object.assign({}, r.params) };
}
function clampNum(v, lo, hi, dflt) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, n));
}
export function liveLabRecipe(lab, state) {
  const st = state || {};
  if (lab === "lab1") {
    // Entry 07 has no compression bit-depth: coarser d maps to larger skew,
    // and the off-by-one flaw maps to higher noise sigma.
    const d = clampNum(st.d, 2, 6, 4);
    const r = baseRecipe("entry-07");
    r.params.skew = (6 - d) * 4;
    r.params.sigma = st.offByOne ? 1 : 0.3;
    r.label = ("PQC Failure Lab 1: d=" + d + (st.offByOne ? ", off-by-one flaw" : ", spec")).slice(0, 64);
    return r;
  }
  if (lab === "lab3") {
    const w = clampNum(st.w, 1, 8, 2);
    const r = baseRecipe("entry-11");
    r.params.errorWeight = Math.min(6, w);
    r.label = ("PQC Failure Lab 3: w=" + w + (w >= 4 ? " (decoding cliff)" : "")).slice(0, 64);
    return r;
  }
  if (lab === "lab4") {
    const g = clampNum(st.guess, 0, 100, 20);
    const mismatch = Math.abs(g - Model.LAB4_SECRET_GUESS);
    const r = baseRecipe("entry-13");
    r.params.delta = Math.round(Math.min(2, (mismatch / 62) * 2) * 100) / 100;
    r.label = ("PQC Failure Lab 4: guess=" + g + (mismatch === 0 ? " (matching, split)" : "")).slice(0, 64);
    return r;
  }
  if (lab === "lab5") {
    const mix = clampNum(st.mix, 0, 100, 100);
    const whip = st.flaw ? 0 : mix / 100;
    const r = baseRecipe("entry-14");
    r.params.whip = whip;
    r.label = ("PQC Failure Lab 5: whip=" + whip.toFixed(2) + (whip === 0 ? " (exposed Oil)" : "")).slice(0, 64);
    return r;
  }
  return null;
}

const liveShareState = {};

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


/* Segmented switch [ Spec-Compliant ] vs [ Inject Known Flaw ]. */
function bindSegment(panel, n, onChange) {
  const spec = panel.querySelector('[data-seg-spec="' + n + '"]');
  const flaw = panel.querySelector('[data-seg-flaw="' + n + '"]');
  if (!spec || !flaw) return;
  function set(isFlaw, fire) {
    spec.setAttribute("aria-pressed", isFlaw ? "false" : "true");
    flaw.setAttribute("aria-pressed", isFlaw ? "true" : "false");
    if (fire) onChange(isFlaw);
  }
  spec.addEventListener("click", () => set(false, true));
  flaw.addEventListener("click", () => set(true, true));
  panel.pqcSetSegment = (isFlaw) => set(isFlaw, false);
}

/* v2.3.0 L1: keep the inline [data-recipe-link] href in sync with the live
 * slider and flaw state, exactly like the Share and Handoff buttons. */
function syncInlineRecipeLink(panel, lab) {
  const link = panel.querySelector("[data-recipe-link]");
  if (!link || !liveShareState[lab]) return;
  const kernel = link.getAttribute("data-recipe-link");
  link.setAttribute("href", recipeShareHref(kernel, false, liveLabRecipe(lab, liveShareState[lab]())));
}


/* v2.3.0: Constant-Time vs. Leaky Execution Trace Overlay (Labs 1, 2, 3).
 * Deterministic toy timing model: flat bars for the constant-time spec path,
 * secret-dependent spikes or early exits when Inject Known Flaw is active. */
function traceModel(lab, flaw, panel) {
  const bars = [];
  if (!flaw) {
    for (let i = 0; i < 16; i++) bars.push(6);
    return { bars, mode: "constant" };
  }
  if (lab === "lab1") {
    // Variable-time fallback / branch on the failing coefficient.
    const pat = [6, 6, 9, 6, 12, 6, 6, 10, 6, 13, 6, 8, 6, 11, 6, 6];
    return { bars: pat, mode: "leaky" };
  }
  if (lab === "lab2") {
    // Rejection loop skipped: every attempt exits after one pass, but the
    // attempt count no longer hides which candidates were near the boundary.
    const pat = [4, 11, 4, 4, 12, 4, 9, 4, 4, 13, 4, 10, 4, 4, 12, 4];
    return { bars: pat, mode: "leaky" };
  }
  // lab3: early-exit syndrome loop; exit iteration depends on error weight.
  const wInput = panel.querySelector("[data-lab3-w]");
  const w = wInput ? Math.max(1, Math.min(8, Number(wInput.value) || 1)) : 4;
  for (let i = 0; i < 16; i++) bars.push(i < Math.max(2, 12 - w) ? 6 : 2);
  return { bars, mode: "leaky" };
}

function updateTraceOverlay(panel, lab) {
  const box = panel.querySelector('[data-trace-overlay="' + lab + '"]');
  if (!box) return;
  const n = lab.slice(3);
  const flawBtn = panel.querySelector('[data-seg-flaw="' + n + '"]');
  const flaw = !!(flawBtn && flawBtn.getAttribute("aria-pressed") === "true");
  const m = traceModel(lab, flaw, panel);
  const host = box.querySelector("[data-trace-bars]");
  const frag = document.createDocumentFragment();
  m.bars.forEach((h, i) => {
    const b = el("span", { className: "pqc-trace-bar" + (m.mode === "leaky" && h !== 6 ? " pqc-trace-spike" : "") });
    b.style.height = (h * 4) + "px";
    b.setAttribute("data-step", String(i + 1));
    frag.appendChild(b);
  });
  host.replaceChildren(frag);
  box.setAttribute("data-trace-mode", m.mode);
  const note = box.querySelector("[data-trace-note]");
  if (note) {
    note.textContent = m.mode === "constant"
      ? "Spec-Compliant: flat, constant-time trace. Every step takes the same toy time, independent of the secret."
      : (lab === "lab3"
        ? "Inject Known Flaw: leaky trace. The decoder exits early once the syndrome clears or stalls, so the step count depends on the secret error."
        : "Inject Known Flaw: leaky trace. Secret-dependent branches add spikes, so the toy timing reveals information about the secret.");
  }
  box.setAttribute("aria-label", note ? note.textContent : "");
}

/* ----------------------------- Lab 1 ----------------------------- */

function createLab1(panel) {
  const canvas = panel.querySelector("canvas");
  const dInput = panel.querySelector("[data-lab1-d]");
  const dOut = panel.querySelector("[data-lab1-d-out]");
  const bug = { checked: false };
  const stats = panel.querySelector("[data-lab1-stats]");
  const link = panel.querySelector("[data-recipe-link]");
  if (link) link.href = recipeShareHref("entry-07", false);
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
    // Safe coefficients are planted + exactLo .. planted + exactHi (inclusive),
    // so the box spans from the lower coefficient to one past the upper one.
    const b1 = Model.lab1Boundaries(cloud.d, cloud.offByOne);
    const lo = cloud.m1 * q / 2 + b1.exactLo;
    const hi = cloud.m1 * q / 2 + b1.exactHi + 1;
    const lo2 = cloud.m2 * q / 2 + b1.exactLo;
    const hi2 = cloud.m2 * q / 2 + b1.exactHi + 1;
    ctx.strokeStyle = COLORS.oracle;
    ctx.lineWidth = 2;
    ctx.strokeRect(X(lo), Y(hi2), X(hi) - X(lo), Y(lo2) - Y(hi2));

    // Divergence zone: exact-safe area that the compressed path decodes differently.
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
    // When the planted coefficient itself fails, the implementation safe range
    // is empty: keep the whole exact cell shaded and draw no dashed safe box.
    if (!b1.implEmpty) {
      ctx.clearRect(X(Math.max(lo, implLo1)), Y(Math.min(hi2, implHi2)), X(Math.min(hi, implHi1)) - X(Math.max(lo, implLo1)), Y(Math.max(lo2, implLo2)) - Y(Math.min(hi2, implHi2)));
    }
    ctx.restore();
    if (!b1.implEmpty) {
      ctx.strokeStyle = COLORS.divergence;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(X(implLo1), Y(implHi2), X(implHi1) - X(implLo1), Y(implLo2) - Y(implHi2));
      ctx.setLineDash([]);
    }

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
    syncInlineRecipeLink(panel, "lab1");
    updateTraceOverlay(panel, "lab1");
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
  liveShareState.lab1 = () => ({ d: Number(dInput.value), offByOne: bug.checked });
  bindSegment(panel, 1, (flaw) => { bug.checked = flaw; recompute(); flashFrames = 20; draw(); });
  recompute();
  return { draw, tick, id: "lab1" };
}

/* ----------------------------- Lab 2 ----------------------------- */

function createLab2(panel) {
  const canvas = panel.querySelector("canvas");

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
    syncInlineRecipeLink(panel, "lab2");
    updateTraceOverlay(panel, "lab2");
  }

  function tick() {
    if (!panel.hidden && cloud && shown < cloud.points.length) {
      shown = Math.min(cloud.points.length, shown + Math.max(1, Math.ceil(cloud.points.length / 60)));
      draw();
    }
  }

  bindSegment(panel, 2, (flaw) => { rejection = !flaw; recompute(); draw(); });
  nInput.addEventListener("input", () => { recompute(); draw(); });
  recompute();
  return { draw, tick, id: "lab2" };
}

/* ----------------------------- Lab 3 ----------------------------- */

function createLab3(panel) {
  const ring = panel.querySelector("[data-lab3-ring]");
  const curveCanvas = panel.querySelector("[data-lab3-curve]");
  const wInput = panel.querySelector("[data-lab3-w]");
  const wOut = panel.querySelector("[data-lab3-w-out]");
  const stepBtn = panel.querySelector("[data-lab3-step]");
  const playBtn = panel.querySelector("[data-lab3-play]");
  const stats = panel.querySelector("[data-lab3-stats]");
  const link = panel.querySelector("[data-recipe-link]");
  if (link) link.href = recipeShareHref("entry-11", false);
  let demo = null;
  let curve = null;
  let frame = 0;
  let playing = false;
  let lastTick = 0;
  let key = "";

  function recompute() {
    key = wInput.value;
    demo = Model.lab3Demo({ w: Number(wInput.value), seed: 7 });
    if (!curve) curve = Model.lab3FailureCurve({ samples: 60, seed: 7 });
    frame = reducedMotion() ? demo.trace.frames.length - 1 : 0;
    playing = !reducedMotion();
    wOut.textContent = String(demo.w);
    playBtn.textContent = playing ? "Pause" : "Play";
  }

  function drawRing() {
    const { ctx, w, h } = setupCanvas(ring);
    const n = demo.n;
    const len = demo.codeLength;
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) / 2 - 22;
    const fr = demo.trace.frames[Math.min(frame, demo.trace.frames.length - 1)];
    const pos = (j) => {
      const a = -Math.PI / 2 + (2 * Math.PI * j) / len;
      return [cx + R * Math.cos(a), cy + R * Math.sin(a)];
    };
    // Parity-check chords: support of h rotated for each check row.
    ctx.strokeStyle = "rgba(127, 179, 255, 0.28)";
    ctx.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      const taps = [];
      for (let j = 0; j < n; j++) if (demo.h[(j - i + n) % n]) taps.push(j);
      for (let a = 0; a < taps.length; a++) {
        for (let b = a + 1; b < taps.length; b++) {
          const p = pos(taps[a]);
          const q = pos(taps[b]);
          ctx.beginPath();
          ctx.moveTo(p[0], p[1]);
          ctx.lineTo(q[0], q[1]);
          ctx.stroke();
        }
      }
      if (fr.syndrome[i]) {
        const p = pos(n + i);
        ctx.strokeStyle = "rgba(255, 176, 0, 0.7)";
        ctx.beginPath();
        ctx.arc(p[0], p[1], 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "rgba(127, 179, 255, 0.28)";
      }
    }
    // Exact oracle reference ring: crisp wireframe.
    ctx.strokeStyle = COLORS.oracle;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, R + 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R - 13, 0, Math.PI * 2);
    ctx.stroke();
    for (let j = 0; j < len; j++) {
      const p = pos(j);
      const err = demo.error[j] === 1;
      const est = fr.estimate[j] === 1;
      const flippedNow = fr.flipped.indexOf(j) >= 0;
      ctx.beginPath();
      ctx.arc(p[0], p[1], err ? 6 : 4, 0, Math.PI * 2);
      if (err && est) ctx.fillStyle = COLORS.ok;
      else if (err && !est) ctx.fillStyle = COLORS.fail;
      else if (!err && est) ctx.fillStyle = COLORS.divergence;
      else ctx.fillStyle = "#1d3a55";
      ctx.fill();
      if (flippedNow) {
        ctx.strokeStyle = COLORS.gold;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p[0], p[1], 9, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = COLORS.text;
    ctx.font = "11px monospace";
    ctx.fillText("step " + fr.iteration + " / " + demo.trace.iterations, 8, 14);
    ctx.fillText("syndrome wt " + fr.syndromeWeight, 8, 28);
    ring.setAttribute("aria-label", "Lab 3 bit ring, 2n = " + len + " bits, step " + fr.iteration + ", syndrome weight " + fr.syndromeWeight + ".");
  }

  function drawCurve() {
    const { ctx, w, h } = setupCanvas(curveCanvas);
    const padL = 36;
    const padB = 26;
    const padT = 14;
    const padR = 12;
    const X = (wt) => padL + ((wt - Model.LAB3_W_MIN) / (Model.LAB3_W_MAX - Model.LAB3_W_MIN)) * (w - padL - padR);
    const Y = (r) => padT + (1 - r) * (h - padT - padB);
    ctx.strokeStyle = COLORS.oracle;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(X(Model.LAB3_W_MIN), Y(1));
    ctx.lineTo(X(Model.LAB3_W_MIN), Y(0));
    ctx.lineTo(X(Model.LAB3_W_MAX), Y(0));
    ctx.stroke();
    ctx.fillStyle = COLORS.text;
    ctx.font = "10px monospace";
    ctx.fillText("100%", 4, Y(1) + 4);
    ctx.fillText("0%", 12, Y(0) + 4);
    ctx.fillText("error weight w ->", padL, h - 8);
    // Divergence zone: shaded band where failure rate exceeds 50%.
    const cliff = curve.curve.find((c) => c.failureRate >= 0.5);
    if (cliff) {
      ctx.fillStyle = "rgba(255, 59, 59, 0.16)";
      ctx.fillRect(X(cliff.w - 0.5), Y(1), X(Model.LAB3_W_MAX) - X(cliff.w - 0.5), Y(0) - Y(1));
    }
    // Waterfall curve (implementation path).
    ctx.strokeStyle = COLORS.cloud;
    ctx.lineWidth = 2;
    ctx.beginPath();
    curve.curve.forEach((c, i) => {
      if (i === 0) ctx.moveTo(X(c.w), Y(c.failureRate));
      else {
        ctx.lineTo(X(c.w), Y(curve.curve[i - 1].failureRate));
        ctx.lineTo(X(c.w), Y(c.failureRate));
      }
    });
    ctx.stroke();
    for (const c of curve.curve) {
      ctx.fillStyle = c.failureRate >= 0.5 ? COLORS.fail : COLORS.cloud;
      ctx.fillRect(X(c.w) - 2.5, Y(c.failureRate) - 2.5, 5, 5);
      ctx.fillStyle = COLORS.text;
      ctx.fillText(String(c.w), X(c.w) - 3, Y(0) + 12);
    }
    // Glowing cursor at selected w.
    const sel = curve.curve.find((c) => c.w === demo.w);
    if (sel) {
      ctx.save();
      ctx.shadowColor = COLORS.gold;
      ctx.shadowBlur = 14;
      ctx.fillStyle = COLORS.gold;
      ctx.beginPath();
      ctx.arc(X(sel.w), Y(sel.failureRate), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = "rgba(255, 210, 74, 0.5)";
      ctx.beginPath();
      ctx.moveTo(X(sel.w), Y(0));
      ctx.lineTo(X(sel.w), Y(sel.failureRate));
      ctx.stroke();
    }
    curveCanvas.setAttribute("aria-label", "Lab 3 failure curve. At error weight " + demo.w + ", decoding failure rate " + (sel ? pct(sel.failureRate) : "n/a") + ".");
  }

  function draw() {
    if (!demo || key !== wInput.value) recompute();
    drawRing();
    drawCurve();
    const sel = curve.curve.find((c) => c.w === demo.w);
    const last = demo.trace.frames[demo.trace.frames.length - 1];
    const outcome = demo.trace.recovered ? "calm recovery: decoded exactly" : (demo.trace.cycle ? "trapped: decoder revisits an earlier estimate" : "failed: syndrome not cleared within " + Model.LAB3_MAX_ITER + " iterations");
    stats.textContent = "Toy code length 2n = " + demo.codeLength + ", injected error weight w = " + demo.w +
      ". Playback step " + Math.min(frame, demo.trace.frames.length - 1) + " of " + last.iteration +
      ". This sample: " + outcome + ". Seeded failure rate at w = " + demo.w + ": " + pct(sel.failureRate) +
      " of " + sel.samples + " samples.";
    syncInlineRecipeLink(panel, "lab3");
    updateTraceOverlay(panel, "lab3");
  }

  function tick(now) {
    if (panel.hidden || !playing || !demo) return;
    if (now - lastTick < 700) return;
    lastTick = now;
    if (frame < demo.trace.frames.length - 1) frame++;
    else frame = 0;
    draw();
  }

  liveShareState.lab3 = () => ({ w: Number(wInput.value) });
  bindSegment(panel, 3, (flaw) => {
    wInput.value = flaw ? "4" : "1";
    recompute();
    draw();
  });
  wInput.addEventListener("input", () => {
    recompute();
    if (panel.pqcSetSegment) panel.pqcSetSegment(Number(wInput.value) >= 4);
    draw();
  });
  stepBtn.addEventListener("click", () => {
    playing = false;
    playBtn.textContent = "Play";
    frame = frame < demo.trace.frames.length - 1 ? frame + 1 : 0;
    draw();
  });
  playBtn.addEventListener("click", () => {
    playing = !playing;
    playBtn.textContent = playing ? "Pause" : "Play";
  });
  recompute();
  return { draw, tick, id: "lab3" };
}

/* ----------------------------- Lab 4 ----------------------------- */

function createLab4(panel) {
  const canvas = panel.querySelector("canvas");
  const gInput = panel.querySelector("[data-lab4-guess]");
  const gOut = panel.querySelector("[data-lab4-guess-out]");
  const stats = panel.querySelector("[data-lab4-stats]");
  const link = panel.querySelector("[data-recipe-link]");
  if (link) link.href = recipeShareHref("entry-13", false);
  let angle = 0.6;

  // Genus-2 double torus as an implicit surface in the projection:
  // sample a grid of (x, y) and keep points inside the outer outline and
  // outside the two holes. The waist half-height shrinks with the neck.
  function inside(x, y, neck) {
    const a = 1.9;
    const b = 0.95;
    const outer = (x * x) / (a * a) + (y * y) / (b * b);
    if (outer > 1) return false;
    // waist pinch: narrow the body near x = 0
    const waist = 0.18 + 0.82 * neck;
    const pinch = 1 - (1 - waist) * Math.exp(-(x * x) / 0.10);
    if (Math.abs(y) > b * pinch * Math.sqrt(Math.max(0, 1 - (x * x) / (a * a))) + 1e-9) return false;
    const holeL = ((x + 0.95) * (x + 0.95)) / 0.30 + (y * y) / 0.16;
    const holeR = ((x - 0.95) * (x - 0.95)) / 0.30 + (y * y) / 0.16;
    if (holeL < 1 || holeR < 1) return false;
    return true;
  }

  function draw() {
    const st = Model.lab4State(Number(gInput.value));
    gOut.textContent = String(st.guess);
    const { ctx, w, h } = setupCanvas(canvas);
    const scale = Math.min(w / 4.4, h / 2.6);
    const cx = w / 2;
    const cy = h / 2;
    const rot = Math.sin(angle) * 0.35;
    const tilt = 0.62;
    const P = (x, y, z) => {
      const xr = x * Math.cos(rot) - y * Math.sin(rot);
      const yr = x * Math.sin(rot) + y * Math.cos(rot);
      return [cx + xr * scale, cy + (yr * tilt - z * 0.8) * scale];
    };
    // Shaded implementation surface: point cloud of the morphing surface.
    const neck = st.split ? 0 : st.neck;
    const steps = 70;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps / 2; j++) {
        const x = -2.1 + (4.2 * i) / steps;
        const y = -1.1 + (2.2 * j) / (steps / 2);
        if (!inside(x, y, neck)) continue;
        const z = 0.42 * Math.sqrt(Math.max(0, 1 - (x * x) / 3.8 - (y * y) / 0.95));
        for (const zz of [z, -z]) {
          const p = P(x, y, zz);
          ctx.fillStyle = st.split ? "rgba(255, 210, 74, 0.75)" : "rgba(80, 110, 190, 0.55)";
          ctx.fillRect(p[0], p[1], 1.8, 1.8);
        }
      }
    }
    // Exact oracle: crisp wireframe of the split reference (two separate rings).
    ctx.strokeStyle = COLORS.oracle;
    ctx.lineWidth = 1.5;
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      for (let k = 0; k <= 80; k++) {
        const t = (2 * Math.PI * k) / 80;
        const x = sgn * 0.95 + 0.78 * Math.cos(t);
        const y = 0.62 * Math.sin(t);
        const p = P(x, y, 0);
        if (k === 0) ctx.moveTo(p[0], p[1]);
        else ctx.lineTo(p[0], p[1]);
      }
      ctx.stroke();
    }
    // Divergence / split marker at the waist.
    const waistPt = P(0, 0, 0);
    if (st.split) {
      ctx.save();
      ctx.shadowColor = COLORS.gold;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = COLORS.gold;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(waistPt[0], waistPt[1], 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = COLORS.gold;
      ctx.font = "12px monospace";
      ctx.fillText("E_1 x E_2", waistPt[0] - 26, waistPt[1] - 24);
    } else {
      ctx.strokeStyle = st.mismatch <= 3 ? COLORS.divergence : "rgba(255, 176, 0, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(waistPt[0], waistPt[1] - 0.5 * scale);
      ctx.lineTo(waistPt[0], waistPt[1] + 0.5 * scale);
      ctx.stroke();
    }
    ctx.fillStyle = COLORS.text;
    ctx.font = "11px monospace";
    ctx.fillText(st.split ? "matching guess: split" : "wrong guess: tangled", 8, 14);
    stats.textContent = "Toy candidate key guess " + st.guess + " (hidden matching coupling at " + st.secretGuess +
      "). Mismatch |guess - match| = " + st.mismatch + ". Neck width (toy splitting delta) = " + fmt(st.neck) +
      ". State: " + st.regime + ".";
    canvas.setAttribute("aria-label", "Lab 4 canvas. Candidate guess " + st.guess + ". " + st.regime + ".");
    syncInlineRecipeLink(panel, "lab4");
  }

  function tick() {
    if (panel.hidden || reducedMotion()) return;
    angle += 0.012;
    draw();
  }

  liveShareState.lab4 = () => ({ guess: Number(gInput.value) });
  bindSegment(panel, 4, (flaw) => {
    gInput.value = flaw ? String(Model.LAB4_SECRET_GUESS) : "20";
    draw();
  });
  gInput.addEventListener("input", () => {
    if (panel.pqcSetSegment) panel.pqcSetSegment(Number(gInput.value) === Model.LAB4_SECRET_GUESS);
    draw();
  });
  return { draw, tick, id: "lab4" };
}


/* Booth Mode: /learn/pqc#demo jumps straight to the interactive labs and
 * switches to a compact header layout so the lab sits above the fold. */
/* Booth deep links: #demo opens the labs on tab 1; #demo-lab1 .. #demo-lab5
 * open the matching tab directly. Handled on load and on hashchange. */
function demoLabFromHash() {
  const m = /^#demo(?:-lab([1-5]))?$/.exec(window.location.hash || "");
  if (!m) return { on: false, lab: 0 };
  return { on: true, lab: m[1] ? Number(m[1]) : 0 };
}

let selectLabTab = null;

function applyBoothMode() {
  const target = demoLabFromHash();
  const on = target.on;
  document.body.classList.toggle("pqc-booth", on);
  const demo = document.getElementById("demo");
  if (on && target.lab && selectLabTab) selectLabTab(target.lab - 1);
  if (on && demo) {
    requestAnimationFrame(() => demo.scrollIntoView({ block: "start", behavior: "auto" }));
  }
}


/* ----------------------------- Lab 5 ----------------------------- */

function createLab5(panel) {
  const canvas = panel.querySelector("canvas");
  const mixInput = panel.querySelector("[data-lab5-mix]");
  const mixOut = panel.querySelector("[data-lab5-mix-out]");
  const nInput = panel.querySelector("[data-lab5-samples]");
  const nOut = panel.querySelector("[data-lab5-samples-out]");
  const stats = panel.querySelector("[data-lab5-stats]");
  const link = panel.querySelector("[data-recipe-link]");
  if (link) link.href = recipeShareHref("entry-14", false);
  let flaw = false;

  function draw() {
    const st = Model.lab5State({ flaw, mix: Number(mixInput.value), samples: Number(nInput.value), seed: 7 });
    mixOut.textContent = String(st.mix);
    nOut.textContent = String(st.samples);
    const { ctx, w, h } = setupCanvas(canvas);
    const cx = w / 2;
    const cy = h / 2;
    const scale = Math.min(w, h) / 3.4;
    const X = (x) => cx + x * scale;
    const Y = (y) => cy - y * scale;
    // Public axes: crisp wireframe reference.
    ctx.strokeStyle = COLORS.oracle;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(X(-1.6), Y(0));
    ctx.lineTo(X(1.6), Y(0));
    ctx.moveTo(X(0), Y(-1.6));
    ctx.lineTo(X(0), Y(1.6));
    ctx.stroke();
    // Implementation cloud: shaded sample points colored by |Q|.
    for (const p of st.points) {
      const a = Math.min(1, Math.abs(p.q) / 1.2);
      ctx.fillStyle = "rgba(127, 179, 255, " + (0.25 + 0.6 * a).toFixed(3) + ")";
      ctx.fillRect(X(p.x) - 1.8, Y(p.y) - 1.8, 3.6, 3.6);
    }
    // Oil line (vanishing region). Exposed -> red/amber divergence; hidden -> muted.
    const d = st.oilDirection;
    ctx.lineWidth = st.exposed ? 4 : 2;
    ctx.strokeStyle = st.exposed ? COLORS.fail : "rgba(255, 210, 74, 0.8)";
    if (st.exposed) {
      ctx.save();
      ctx.shadowColor = COLORS.divergence;
      ctx.shadowBlur = 12;
    }
    ctx.beginPath();
    ctx.moveTo(X(-1.6 * d[0]), Y(-1.6 * d[1]));
    ctx.lineTo(X(1.6 * d[0]), Y(1.6 * d[1]));
    ctx.stroke();
    if (st.exposed) ctx.restore();
    // Exact oracle marker: the hidden Oil line reference is drawn dashed green.
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = COLORS.oracle;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(-1.5 * d[0]), Y(-1.5 * d[1]));
    ctx.lineTo(X(1.5 * d[0]), Y(1.5 * d[1]));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = COLORS.text;
    ctx.font = "11px monospace";
    ctx.fillText(st.exposed ? "Oil basis exposed" : "Oil line hidden", 8, 14);
    stats.textContent = "Toy UOV map Q = v^2 + 0.8 v o. Mode: " + (st.flaw ? "Inject Known Flaw" : "Spec-Compliant") +
      ". Mixing whip = " + st.whip.toFixed(2) + ", Oil line angle from public y axis = " + st.oilAngleDeg.toFixed(1) +
      " deg. Max |Q| on the Oil line = " + st.maxOilResidual.toFixed(3) + " (uov_oil_vanishes). State: " + st.regime + ".";
    canvas.setAttribute("aria-label", "Lab 5 canvas. " + st.regime + ".");
    syncInlineRecipeLink(panel, "lab5");
  }

  liveShareState.lab5 = () => ({ flaw, mix: Number(mixInput.value) });
  bindSegment(panel, 5, (f) => { flaw = f; draw(); });
  mixInput.addEventListener("input", () => {
    flaw = Number(mixInput.value) === 0;
    if (panel.pqcSetSegment) panel.pqcSetSegment(flaw);
    draw();
  });
  nInput.addEventListener("input", draw);
  return { draw, tick: () => {}, id: "lab5" };
}

/* ----------------------------- mount ----------------------------- */


function wireShareButtons(root) {
  root.querySelectorAll(".pqc-share-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const status = btn.parentNode.querySelector("[data-share-status]");
      const kernel = btn.getAttribute("data-share-recipe");
      const lab = btn.getAttribute("data-share-lab");
      let path = btn.getAttribute("data-share-link") || "/learn/pqc#demo";
      if (kernel) {
        const live = lab && liveShareState[lab] ? liveLabRecipe(lab, liveShareState[lab]()) : null;
        path = recipeShareHref(kernel, false, live);
      }
      const url = window.location.origin + path;
      const done = (msg) => { if (status) status.textContent = msg; };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(url).then(() => done("Copied!"), () => done("Share link: " + url));
      } else {
        done("Share link: " + url);
      }
    });
  });
}


/* ----------------------------- v2.2.0 additions ----------------------------- */

/* Predict-Before-Run micro-checks: one click gives instant inline feedback.
 * Never disables or blocks any lab control. */
function wirePredictChecks(root) {
  root.querySelectorAll("[data-predict]").forEach((box) => {
    const feedback = box.querySelector("[data-predict-feedback]");
    const buttons = Array.from(box.querySelectorAll("[data-predict-choice]"));
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        buttons.forEach((b) => b.setAttribute("aria-pressed", b === btn ? "true" : "false"));
        const ok = btn.getAttribute("data-predict-correct") === "1";
        box.setAttribute("data-predict-result", ok ? "correct" : "incorrect");
        if (feedback) {
          feedback.textContent = ok
            ? "Correct. Now run the lab and compare with what you see."
            : "Not quite. Run the lab with Inject Known Flaw and check again.";
        }
      });
    });
  });
}

export const HANDOFF = Object.freeze({
  lab1: Object.freeze({
    title: "Lab 1 - ML-KEM (FIPS 203) Compression and Rounding Boundary",
    failure: "Compression rounding pushes noisy ciphertexts across the decoding boundary; an off-by-one in Compress shifts the boundary further.",
    admin: "Ship ML-KEM only with integer Compress_d / Decompress_d and a hybrid X25519 + ML-KEM-768 rollout plan.",
    proof: "On /learn/pqc, click Inject Known Flaw in Lab 1 and confirm the failure rate rises at every bit depth d. Then open the live ?recipe= link on /research to reproduce that state and verify the Entry 07 SHA-256 receipt.",
    rollback: "Keep the X25519 share in the X25519 + ML-KEM-768 hybrid combiner so traffic stays protected by X25519 if ML-KEM needs to be replaced.",
    kernel: "entry-07",
  }),
  lab2: Object.freeze({
    title: "Lab 2 - ML-DSA (FIPS 204) Rejection-Sampling Leakage",
    failure: "Skipping the rejection loop leaves a signature cloud whose centroid drifts toward the hidden secret s.",
    admin: "Accept an ML-DSA signer only after review confirms the rejection loop and its bounds checks cannot be bypassed.",
    proof: "Open /learn/pqc#demo-lab2, switch Rejection Loop OFF, and confirm the signature centroid drifts toward s.",
    rollback: "Keep Ed25519 or ECDSA beside ML-DSA in the hybrid signature so verification can fall back to the classical signature.",
    kernel: null,
  }),
  lab3: Object.freeze({
    title: "Lab 3 - HQC (Entry 11) Syndrome Decoding Cliff",
    failure: "Above the decoding cliff, the bit-flip decoder stops recovering the injected error.",
    admin: "Keep HQC as a code-based diversity backup and require a fixed decoder iteration count before approval.",
    proof: "Open the live ?recipe= link, raise w past the cliff, and confirm decoding fails sharply instead of gradually.",
    rollback: "Keep HQC as the code-based diversity backup beside the X25519 + ML-KEM hybrid, not as a rip-and-replace of it.",
    kernel: "entry-11",
  }),
  lab4: Object.freeze({
    title: "Lab 4 - SIDH / Castryck-Decru Genus-2 Splitting (Entry 13)",
    failure: "A matching torsion guess makes the genus-2 curve split into a product of elliptic curves.",
    admin: "Remove legacy SIDH / SIKE code paths; larger keys do not fix the structural break.",
    proof: "On /learn/pqc, click Inject Known Flaw in Lab 4 (or set the matching torsion guess) and confirm the genus-2 surface splits into two rings. Then open the live ?recipe= link on /research to reproduce that state and verify the Entry 13 SHA-256 receipt.",
    rollback: "SIDH is retired; keep crypto-agility and hybrid combiners so a scheme that breaks after review can be swapped out.",
    kernel: "entry-13",
  }),
  lab5: Object.freeze({
    title: "Lab 5 - UOV / MAYO Oil-Subspace Rank and Polar-Form Leaks (Entry 14)",
    failure: "Weak or non-invertible mixing leaves the Oil subspace aligned with public coordinates, so the vanishing region becomes visible.",
    admin: "Treat UOV / MAYO as compact-signature research or backup, and require a full-rank mixing check at key generation.",
    proof: "Open the live ?recipe= link, set mixing whip to 0, and confirm the Oil line lines up with a public axis.",
    rollback: "Keep UOV / MAYO as compact-signature research or backup beside the Ed25519/ECDSA + ML-DSA hybrid.",
    kernel: "entry-14",
  }),
});

function lab2StateText() {
  if (typeof document === "undefined") return "current Lab 2 state";
  const panel = document.querySelector('[data-lab-panel="lab2"]');
  const flawBtn = panel ? panel.querySelector('[data-seg-flaw="2"]') : null;
  const n = panel ? panel.querySelector("[data-lab2-n]") : null;
  const flaw = flawBtn && flawBtn.getAttribute("aria-pressed") === "true";
  return "Rejection Loop " + (flaw ? "OFF (Inject Known Flaw)" : "ON (Spec-Compliant)") + ", N = " + (n ? n.value : "200");
}

/* Plain-ASCII Markdown handoff block. Engineer Proof carries the live
 * ?recipe= link (Labs 1, 3, 4, 5) or the #demo-lab2 link (Lab 2), reflecting
 * the current slider and mode state exactly like the share button. */
export function buildHandoffSnippet(lab, origin) {
  const h = HANDOFF[lab];
  if (!h) return "";
  const base = origin || (typeof window !== "undefined" ? window.location.origin : "https://fractals.desync.us");
  let link;
  let state = "";
  if (h.kernel) {
    const live = liveShareState[lab] ? liveLabRecipe(lab, liveShareState[lab]()) : null;
    link = base + recipeShareHref(h.kernel, false, live);
    if (live) state = " (live state: " + live.label + ")";
  } else {
    link = base + "/learn/pqc#demo-lab2";
    state = " (live state: " + lab2StateText() + ")";
  }
  return [
    "## PQC Handoff: " + h.title,
    "",
    "- Failure Mode: " + h.failure,
    "- Admin Gate: " + h.admin,
    "- Engineer Proof: " + h.proof + state + " Link: " + link,
    "- Hybrid Rollback: " + h.rollback,
    "",
  ].join("\n");
}

function wireHandoffButtons(root) {
  root.querySelectorAll("[data-handoff-lab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const status = btn.parentNode.querySelector("[data-handoff-status]");
      const text = buildHandoffSnippet(btn.getAttribute("data-handoff-lab"));
      const done = (msg) => { if (status) status.textContent = msg; };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(text).then(() => done("Copied!"), () => done("Handoff snippet: " + text));
      } else {
        done("Handoff snippet: " + text);
      }
    });
  });
}

/* Hybrid Wire-Budget bars. Values come from the static table data attributes. */
export const WIRE_MTU_LOW = 1200;
export const WIRE_MTU_HIGH = 1460;

function renderWireBars(section, metric) {
  const host = section.querySelector("[data-wire-bars]");
  if (!host) return;
  const rows = Array.from(section.querySelectorAll("[data-wire-row]"));
  const vals = rows.map((r) => Number(r.getAttribute("data-" + metric)) || 0);
  const scale = Math.max(WIRE_MTU_HIGH * 1.1, ...vals);
  const frag = document.createDocumentFragment();
  rows.forEach((r, i) => {
    const v = vals[i];
    const row = el("div", { className: "pqc-wire-row", "data-wire-bar-row": r.getAttribute("data-wire-row") });
    const label = el("span", { className: "pqc-wire-label" }, r.querySelector("td") ? r.querySelector("td").textContent : "");
    const track = el("span", { className: "pqc-wire-track" });
    const fill = el("span", { className: "pqc-wire-fill" + (v > WIRE_MTU_HIGH ? " pqc-wire-over" : "") });
    fill.style.width = ((v / scale) * 100).toFixed(2) + "%";
    track.appendChild(fill);
    const band = el("span", { className: "pqc-wire-mtu", "aria-hidden": "true" });
    if (i === 0) band.appendChild(el("span", { className: "pqc-wire-mtu-label" }, "MTU"));
    band.style.left = ((WIRE_MTU_LOW / scale) * 100).toFixed(2) + "%";
    band.style.width = (((WIRE_MTU_HIGH - WIRE_MTU_LOW) / scale) * 100).toFixed(2) + "%";
    track.appendChild(band);
    const val = el("span", { className: "pqc-wire-val" }, v.toLocaleString("en-US") + " B" + (v > WIRE_MTU_HIGH ? " (over MTU)" : (v >= WIRE_MTU_LOW ? " (in MTU band)" : "")));
    row.appendChild(label);
    row.appendChild(track);
    row.appendChild(val);
    frag.appendChild(row);
  });
  const legend = el("p", { className: "pqc-wire-legend" }, "Shaded band (MTU) = ~1,200-1,460 B single-packet MTU line. Scale max " + Math.round(scale).toLocaleString("en-US") + " B.");
  frag.appendChild(legend);
  host.replaceChildren(frag);
  host.setAttribute("data-wire-metric-shown", metric);
}

function wireBudget(section) {
  if (!section) return;
  const buttons = Array.from(section.querySelectorAll("[data-wire-metric]"));
  function show(metric) {
    buttons.forEach((b) => b.setAttribute("aria-pressed", b.getAttribute("data-wire-metric") === metric ? "true" : "false"));
    renderWireBars(section, metric);
  }
  buttons.forEach((b) => b.addEventListener("click", () => show(b.getAttribute("data-wire-metric"))));
  show("pk");
}

export function mountPqcFailureLabs() {
  const root = document.getElementById("demo");
  if (!root) return null;
  wireShareButtons(root);
  wireHandoffButtons(root);
  wirePredictChecks(root);
  wireBudget(document.getElementById("wireBudget"));
  const panels = Array.from(root.querySelectorAll("[data-lab-panel]"));
  const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
  const labs = [];
  for (const p of panels) {
    const kind = p.getAttribute("data-lab-panel");
    if (kind === "lab1") labs.push(createLab1(p));
    else if (kind === "lab2") labs.push(createLab2(p));
    else if (kind === "lab3") labs.push(createLab3(p));
    else if (kind === "lab4") labs.push(createLab4(p));
    else if (kind === "lab5") labs.push(createLab5(p));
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
  function loop(now) {
    labs.forEach((l) => l.tick(now || 0));
    raf = requestAnimationFrame(loop);
  }
  if (typeof requestAnimationFrame === "function") raf = requestAnimationFrame(loop);
  window.addEventListener("resize", () => labs.forEach((l) => l.draw()));
  window.addEventListener("pagehide", () => { if (raf) cancelAnimationFrame(raf); });

  selectLabTab = (i) => selectTab(i, false);
  applyBoothMode();
  window.addEventListener("hashchange", applyBoothMode);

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
