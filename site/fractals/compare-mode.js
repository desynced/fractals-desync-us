/* Snapshot A / Live B Split-Screen Comparison for fractals.desync.us viewers.
 * Compares frozen 2D Snapshot A (left canvas overlay with recorded params & camera) against live WebGL2 State B
 * across a draggable vertical wipe divider with pointer, touch, and keyboard
 * accessibility. Zero overhead when inactive; clean teardown on unmount.
 * Zero client-side storage. Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { snapshotsFor } from "./snapshots.js?v=80";

export const DEFAULT_WIPE_RATIO = 0.5;
export const MIN_WIPE_RATIO = 0.02;
export const MAX_WIPE_RATIO = 0.98;

export function clampWipeRatio(ratio) {
  const n = Number(ratio);
  if (!Number.isFinite(n)) return DEFAULT_WIPE_RATIO;
  if (n < MIN_WIPE_RATIO) return MIN_WIPE_RATIO;
  if (n > MAX_WIPE_RATIO) return MAX_WIPE_RATIO;
  return n;
}

export function stepWipeRatio(ratio, delta) {
  const base = clampWipeRatio(ratio);
  const d = Number(delta);
  if (!Number.isFinite(d)) return base;
  return clampWipeRatio(base + d);
}

export const CAMERA_SYNC_KEYS = Object.freeze([
  "view", "zoom", "panX", "panY", "yawOff", "pitchOff", "zFree",
]);

// Curated scientific A/B comparison pairs across every instrument (same camera, distinct math).
export const SCIENTIFIC_COMPARE_PAIRS = Object.freeze({
  "twin-spiral-kleinian-column": {
    labelA: "Base spiral (Breath off)",
    stateA: { cjRe: 0.2816, cjIm: 0.0094, breath: 0.0 },
    labelB: "Perturbed Spiral",
    stateB: { cjRe: 0.3400, cjIm: 0.0420, breath: 0.55 },
  },
  "henon-atanh-bifolium-totem": {
    labelA: "Mild Nonlinearity",
    stateA: { gain: 0.85, warp: 0.15 },
    labelB: "Stronger warp (gain=1.45)",
    stateB: { gain: 1.45, warp: 0.65 },
  },
  "mandelbox-cathedral": {
    labelA: "Standard Fold (s=-1.94)",
    stateA: { scale: -1.94, minR: 0.48, twist: 0.10 },
    labelB: "Deep Twisting Vault",
    stateB: { scale: -2.18, minR: 0.32, twist: 0.36 },
  },
  "quaternion-julia-4d": {
    labelA: "Base W=0, XW=0.20",
    stateA: { wslice: 0.0, rotXW: 0.20 },
    labelB: "Base W=0.38, XW=0.85",
    stateB: { wslice: 0.38, rotXW: 0.85 },
  },
  "apollonian-crystal-tunnel": {
    labelA: "Canonical Gasket (1.28)",
    stateA: { invScale: 1.28, twist: 0.38 },
    labelB: "Tight Inversion (1.42)",
    stateB: { invScale: 1.42, twist: 0.72 },
  },
  "hyperbolic-modular-honeycomb": {
    labelA: "Cusp Horizon",
    stateA: { cusp: 0.52, thick: 0.05 },
    labelB: "Deep Geodesic Lattice",
    stateB: { cusp: 0.82, thick: 0.03 },
  },
  "lwe-lattice-horizon": {
    labelA: "Clean Rhythm (sigma=0)",
    stateA: { sigma: 0.00, skew: 0.45, dualMix: 0.0 },
    labelB: "LWE Noise (sigma=0.38)",
    stateB: { sigma: 0.38, skew: 0.45, dualMix: 0.0 },
  },
  "delay-differential-silk-attractor": {
    labelA: "Control u=1.2, damping=1.15",
    stateA: { tau: 1.20, damp: 1.15 },
    labelB: "Control u=2.4, damping=0.65",
    stateB: { tau: 2.40, damp: 0.65 },
  },
  "supersingular-isogeny-expander": {
    labelA: "Fast Mixing (lazy=0.05)",
    stateA: { lazy: 0.05, curve: 0.45 },
    labelB: "Lazy Walk (lazy=0.55)",
    stateB: { lazy: 0.55, curve: 0.45 },
  },
  "fricke-vogt-quasicrystal-cavity": {
    labelA: "Cayley Pinch (C=0)",
    stateA: { invC: 0.00, depth: 14 },
    labelB: "Closed Pillow (C=-0.22)",
    stateB: { invC: -0.22, depth: 18 },
  },
  "hqc-syndrome-decoding": {
    labelA: "Low weight (t=4)",
    stateA: { errT: 4 },
    labelB: "High Error Weight (t=18)",
    stateB: { errT: 18 },
  },
  "fri-polynomial-folding": {
    labelA: "Honest low degree",
    stateA: { fraudAmp: 0.0, fraudOn: false, fraudList: "", fraudIdx: 11, highDegree: false, foldFocus: 0 },
    labelB: "Leaf 11 (amplitude=0.85)",
    stateB: { fraudAmp: 0.85, fraudOn: true, fraudList: "11", fraudIdx: 11, highDegree: false, foldFocus: 0 },
  },
  "genus2-richelot-humbert": {
    labelA: "Rapid Richelot Mixing",
    stateA: { lazy: 0.05 },
    labelB: "Slow Lazy Diffusion",
    stateB: { lazy: 0.60 },
  },
  "multivariate-quadric-trapdoor": {
    labelA: "Secret Oil Frame (twist=0)",
    stateA: { twist: 0.00, whip: 0.0 },
    labelB: "Twist=1.08, toy mix=0.35",
    stateB: { twist: 1.08, whip: 0.35 },
  },
  "slh-dsa-hypertree": {
    labelA: "Intact Hypertree (reuse=0)",
    stateA: { forsReuse: 0.0 },
    labelB: "Expected occupancy (reuse=0.82)",
    stateB: { forsReuse: 0.82 },
  },
  "falcon-fndsa-lattice": {
    labelA: "Short Private Basis (skew=0)",
    stateA: { skew: 0.0, ortho: 0.9 },
    labelB: "Skewed Public Basis (skew=1.85)",
    stateB: { skew: 1.85, ortho: 0.25 },
  },
  "fhe-noise-budget-cliff": {
    labelA: "Lower depth (L=1.5)",
    stateA: { depth: 1.5, bootstrap: 0.0 },
    labelB: "Higher depth (L=10.8)",
    stateB: { depth: 10.8, bootstrap: 0.0 },
  },
  "tropical-padic-tree": {
    labelA: "Tropical Spine (p=3)",
    stateA: { primeIdx: 1, blend: 0.15 },
    labelB: "Pentadic Tree (p=5)",
    stateB: { primeIdx: 2, blend: 0.85 },
  },
});

function cloneState(s) {
  return Object.assign({}, s || {});
}

export function syncCameraIntoStates(cameraState, stateA, stateB) {
  const cam = cameraState || {};
  const nextA = cloneState(stateA);
  const nextB = cloneState(stateB);
  for (let i = 0; i < CAMERA_SYNC_KEYS.length; i++) {
    const k = CAMERA_SYNC_KEYS[i];
    if (Object.prototype.hasOwnProperty.call(cam, k) && cam[k] !== undefined) {
      nextA[k] = cam[k];
      nextB[k] = cam[k];
    }
  }
  return { stateA: nextA, stateB: nextB };
}

export function defaultComparePair(slug) {
  const sci = SCIENTIFIC_COMPARE_PAIRS[slug];
  if (sci) {
    return {
      stateA: cloneState(sci.stateA),
      labelA: sci.labelA,
      stateB: cloneState(sci.stateB),
      labelB: sci.labelB,
    };
  }
  const shots = snapshotsFor(slug);
  const a = shots[0] || { id: "overview", name: "State A", state: {} };
  const b = shots[1] || shots[0] || { id: "detail", name: "State B", state: {} };
  return {
    stateA: cloneState(a.state),
    labelA: a.name || "State A",
    stateB: cloneState(b.state),
    labelB: b.name || "State B",
  };
}

export function splitParamsAndCamera(st) {
  const params = {};
  const camera = {};
  if (!st || typeof st !== "object") return { params, camera };
  const keys = Object.keys(st);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (CAMERA_SYNC_KEYS.indexOf(k) >= 0) {
      camera[k] = st[k];
    } else {
      params[k] = st[k];
    }
  }
  return { params, camera };
}

function summarizeStateBrief(obj, maxKeys = 3) {
  if (!obj || typeof obj !== "object") return "";
  const keys = Object.keys(obj).filter((k) => {
    const v = obj[k];
    return typeof v === "number" || typeof v === "string" || typeof v === "boolean";
  });
  if (!keys.length) return "";
  const parts = [];
  for (let i = 0; i < Math.min(keys.length, maxKeys); i++) {
    const k = keys[i];
    const v = obj[k];
    parts.push(k + "=" + (typeof v === "number" ? Number(v.toFixed(3)) : String(v)));
  }
  return parts.join(", ");
}

export function createCompareController(opts = {}) {
  const slug = opts.slug || "";
  const pair = defaultComparePair(slug);
  const cleanups = [];
  const initSplitA = splitParamsAndCamera(pair.stateA);
  let state = {
    active: false,
    mode: "snapshot-a-live-b",
    sideAMode: "frozen-2d-snapshot",
    sideBMode: "live-webgl2",
    ratio: DEFAULT_WIPE_RATIO,
    stateA: Object.assign({}, pair.stateA),
    labelA: pair.labelA,
    capturedParamsA: initSplitA.params,
    capturedCameraA: initSplitA.camera,
    capturedAtA: null,
    stateB: Object.assign({}, pair.stateB),
    labelB: pair.labelB,
  };

  function getState() {
    return {
      active: state.active,
      mode: state.mode,
      sideAMode: state.sideAMode,
      sideBMode: state.sideBMode,
      ratio: state.ratio,
      stateA: Object.assign({}, state.stateA),
      labelA: state.labelA,
      capturedParamsA: Object.assign({}, state.capturedParamsA),
      capturedCameraA: Object.assign({}, state.capturedCameraA),
      capturedAtA: state.capturedAtA,
      stateB: Object.assign({}, state.stateB),
      labelB: state.labelB,
    };
  }

  function enter() {
    state.active = true;
    state.ratio = clampWipeRatio(state.ratio);
    return getState();
  }

  function exit() {
    state.active = false;
    return getState();
  }

  function setRatio(r) {
    state.ratio = clampWipeRatio(r);
    return state.ratio;
  }

  function stepRatio(delta) {
    state.ratio = stepWipeRatio(state.ratio, delta);
    return state.ratio;
  }

  function captureA(nextState, label) {
    const snap = Object.assign({}, nextState || {});
    const split = splitParamsAndCamera(snap);
    state.stateA = snap;
    state.labelA = label || "Snapshot A";
    state.capturedParamsA = split.params;
    state.capturedCameraA = split.camera;
    state.capturedAtA = new Date().toISOString();
    return getState();
  }

  function captureB(nextState, label) {
    state.stateB = Object.assign({}, nextState || {});
    state.labelB = label || "Live B";
    return getState();
  }

  function syncCameras(cameraState) {
    const synced = syncCameraIntoStates(cameraState, state.stateA, state.stateB);
    state.stateA = synced.stateA;
    state.stateB = synced.stateB;
    return getState();
  }

  function swap() {
    const tmpS = cloneState(state.stateA);
    const tmpL = state.labelA;
    const nextA = cloneState(state.stateB);
    const splitA = splitParamsAndCamera(nextA);
    state.stateA = nextA;
    state.labelA = state.labelB;
    state.capturedParamsA = splitA.params;
    state.capturedCameraA = splitA.camera;
    state.capturedAtA = new Date().toISOString();
    state.stateB = tmpS;
    state.labelB = tmpL;
    return getState();
  }

  function onCleanup(fn) {
    if (typeof fn === "function") cleanups.push(fn);
  }

  function destroy() {
    state.active = false;
    while (cleanups.length) {
      const fn = cleanups.pop();
      try { fn(); } catch (_) {}
    }
  }

  return {
    getState,
    enter,
    exit,
    setRatio,
    stepRatio,
    captureA,
    captureB,
    syncCameras,
    swap,
    onCleanup,
    destroy,
  };
}

function findViewerCanvas(host) {
  if (!host) return null;
  const canvases = host.querySelectorAll("canvas");
  for (let i = 0; i < canvases.length; i++) {
    if (!canvases[i].classList.contains("compare-canvas-a")) return canvases[i];
  }
  return null;
}

function nextFrames(count, cb) {
  let left = Math.max(1, count | 0);
  let rafId = 0;
  let cancelled = false;
  function tick() {
    if (cancelled) return;
    left -= 1;
    if (left <= 0) {
      rafId = 0;
      cb();
    } else {
      rafId = requestAnimationFrame(tick);
    }
  }
  rafId = requestAnimationFrame(tick);
  return () => {
    cancelled = true;
    if (rafId) cancelAnimationFrame(rafId);
  };
}

export function mountCompareMode(host, deps) {
  if (!host || !deps) return null;
  const slug = deps.slug || "";
  const signal = deps.signal;
  const readMath = typeof deps.readMath === "function" ? deps.readMath : () => ({});
  const applyState = typeof deps.applyState === "function" ? deps.applyState : () => {};
  const toggleBtn = host.querySelector("#compareModeBtn");
  const ctrl = createCompareController({ slug });

  let overlay = null;
  let canvasA = null;
  let divider = null;
  let handle = null;
  let tagA = null;
  let tagB = null;
  let cancelPending = null;
  let overlayAbort = null;

  function stopPending() {
    if (cancelPending) {
      cancelPending();
      cancelPending = null;
    }
  }

  function syncOverlayBox() {
    if (!overlay) return;
    const glCanvas = findViewerCanvas(host);
    if (!glCanvas) return;
    const rect = glCanvas.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    overlay.style.left = (rect.left - hostRect.left) + "px";
    overlay.style.top = (rect.top - hostRect.top) + "px";
    overlay.style.width = rect.width + "px";
    overlay.style.height = rect.height + "px";
  }

  function captureLiveIntoCanvasA() {
    const glCanvas = findViewerCanvas(host);
    if (!glCanvas || !canvasA) return false;
    const w = glCanvas.width || Math.max(1, Math.round(glCanvas.clientWidth));
    const h = glCanvas.height || Math.max(1, Math.round(glCanvas.clientHeight));
    if (canvasA.width !== w || canvasA.height !== h) {
      canvasA.width = w;
      canvasA.height = h;
    }
    const ctx = canvasA.getContext("2d");
    if (!ctx) return false;
    try {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(glCanvas, 0, 0, w, h);
      return true;
    } catch (_) {
      return false;
    }
  }

  function renderWipeUI() {
    if (deps && typeof deps.readMath === "function") ctrl.syncCameras(deps.readMath());
    const st = ctrl.getState();
    const pct = (st.ratio * 100).toFixed(2) + "%";
    const rightInset = ((1 - st.ratio) * 100).toFixed(2) + "%";
    if (canvasA) {
      canvasA.style.clipPath = "inset(0 " + rightInset + " 0 0)";
    }
    if (divider) {
      divider.style.left = pct;
    }
    if (handle) {
      handle.setAttribute("aria-valuenow", String(Math.round(st.ratio * 100)));
    }
    if (tagA) {
      const pBrief = summarizeStateBrief(st.capturedParamsA, 3);
      const cBrief = summarizeStateBrief(st.capturedCameraA, 2);
      const metaSuffix = pBrief ? (" [" + pBrief + (cBrief ? "; cam: " + cBrief : "") + "]") : "";
      tagA.textContent = "Snapshot A (frozen 2D): " + st.labelA + metaSuffix;
      tagA.title = "Frozen 2D Snapshot A | params: " + JSON.stringify(st.capturedParamsA) + " | camera: " + JSON.stringify(st.capturedCameraA);
      tagA.setAttribute("data-side-mode", st.sideAMode);
      tagA.setAttribute("data-captured-params", JSON.stringify(st.capturedParamsA));
      tagA.setAttribute("data-captured-camera", JSON.stringify(st.capturedCameraA));
    }
    if (tagB) {
      tagB.textContent = "Live B (WebGL2): " + st.labelB;
      tagB.title = "Live interactive WebGL2 renderer (State B)";
      tagB.setAttribute("data-side-mode", st.sideBMode);
    }
  }

  function tearDownOverlay() {
    stopPending();
    if (overlayAbort) {
      overlayAbort.abort();
      overlayAbort = null;
    }
    if (overlay && overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
    overlay = null;
    canvasA = null;
    divider = null;
    handle = null;
    tagA = null;
    tagB = null;
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-pressed", "false");
      toggleBtn.textContent = "[ compare ]";
    }
  }

  function exitCompare() {
    ctrl.exit();
    tearDownOverlay();
  }

  function enterCompare() {
    if (ctrl.getState().active) return;
    ctrl.enter();
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-pressed", "true");
      toggleBtn.textContent = "[ compare A/B: ON ]";
    }

    overlayAbort = new AbortController();
    const ovSig = overlayAbort.signal;

    overlay = document.createElement("div");
    overlay.className = "compare-overlay";
    overlay.id = "compareOverlay";
    overlay.setAttribute("data-compare-mode", "snapshot-a-live-b");

    canvasA = document.createElement("canvas");
    canvasA.className = "compare-canvas-a";
    canvasA.setAttribute("aria-hidden", "true");
    overlay.appendChild(canvasA);

    tagA = document.createElement("div");
    tagA.className = "compare-tag compare-tag-a";
    overlay.appendChild(tagA);

    tagB = document.createElement("div");
    tagB.className = "compare-tag compare-tag-b";
    overlay.appendChild(tagB);

    divider = document.createElement("div");
    divider.className = "compare-divider";
    handle = document.createElement("button");
    handle.type = "button";
    handle.className = "compare-handle";
    handle.setAttribute("role", "slider");
    handle.setAttribute("aria-label", "Snapshot A / Live B split-screen divider");
    handle.setAttribute("aria-valuemin", String(Math.round(MIN_WIPE_RATIO * 100)));
    handle.setAttribute("aria-valuemax", String(Math.round(MAX_WIPE_RATIO * 100)));
    handle.setAttribute("aria-valuenow", String(Math.round(DEFAULT_WIPE_RATIO * 100)));
    handle.textContent = "<|>";
    divider.appendChild(handle);
    overlay.appendChild(divider);

    const bar = document.createElement("div");
    bar.className = "compare-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Snapshot A / Live B comparison controls");
    const btns = [
      { act: "set-a", label: "[ freeze snapshot A ]", title: "Capture current live WebGL2 view as frozen 2D Snapshot A" },
      { act: "set-b", label: "[ set live B ]", title: "Record current live WebGL2 parameters as State B" },
      { act: "swap", label: "[ swap A/B ]", title: "Freeze current Live B as Snapshot A and load previous State A into Live B" },
      { act: "exit", label: "[ exit compare ]", title: "Exit Snapshot A / Live B comparison" },
    ];
    for (let i = 0; i < btns.length; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn";
      b.setAttribute("data-cmp", btns[i].act);
      b.title = btns[i].title;
      b.textContent = btns[i].label;
      bar.appendChild(b);
    }
    overlay.appendChild(bar);

    host.appendChild(overlay);
    syncOverlayBox();
    renderWipeUI();

    const setFromClientX = (clientX) => {
      if (!overlay) return;
      const rect = overlay.getBoundingClientRect();
      if (rect.width <= 0) return;
      ctrl.setRatio((clientX - rect.left) / rect.width);
      renderWipeUI();
    };

    let dragging = false;
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      try { handle.setPointerCapture(e.pointerId); } catch (_) {}
      setFromClientX(e.clientX);
    }, { signal: ovSig });

    handle.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      e.preventDefault();
      setFromClientX(e.clientX);
    }, { signal: ovSig });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    handle.addEventListener("pointerup", endDrag, { signal: ovSig });
    handle.addEventListener("pointercancel", endDrag, { signal: ovSig });

    handle.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 0.10 : 0.02;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        ctrl.stepRatio(-step);
        renderWipeUI();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        ctrl.stepRatio(step);
        renderWipeUI();
      } else if (e.key === "Home") {
        e.preventDefault();
        e.stopPropagation();
        ctrl.setRatio(0.05);
        renderWipeUI();
      } else if (e.key === "End") {
        e.preventDefault();
        e.stopPropagation();
        ctrl.setRatio(0.95);
        renderWipeUI();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        exitCompare();
      }
    }, { signal: ovSig });

    bar.addEventListener("click", (e) => {
      const btn = e.target && e.target.closest ? e.target.closest("[data-cmp]") : null;
      if (!btn) return;
      const act = btn.getAttribute("data-cmp");
      if (act === "exit") {
        exitCompare();
      } else if (act === "set-a") {
        ctrl.captureA(readMath(), "Custom A");
        captureLiveIntoCanvasA();
        renderWipeUI();
      } else if (act === "set-b") {
        ctrl.captureB(readMath(), "Custom B");
        renderWipeUI();
      } else if (act === "swap") {
        stopPending();
        const prev = ctrl.getState();
        ctrl.captureB(readMath(), prev.labelB);
        captureLiveIntoCanvasA();
        ctrl.swap();
        const next = ctrl.getState();
        applyState(next.stateB);
        renderWipeUI();
      }
    }, { signal: ovSig });

    window.addEventListener("resize", syncOverlayBox, { signal: ovSig });

    // Render State A -> freeze into 2D Snapshot A -> apply State B into live WebGL2
    const initPair = ctrl.getState();
    applyState(initPair.stateA);
    stopPending();
    cancelPending = nextFrames(3, () => {
      ctrl.captureA(Object.assign({}, readMath(), initPair.stateA), initPair.labelA);
      captureLiveIntoCanvasA();
      applyState(initPair.stateB);
      renderWipeUI();
    });
  }

  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      if (ctrl.getState().active) exitCompare();
      else enterCompare();
    }, signal ? { signal } : undefined);
  }

  ctrl.onCleanup(tearDownOverlay);
  if (signal) {
    signal.addEventListener("abort", () => ctrl.destroy());
  }

  return ctrl;
}
