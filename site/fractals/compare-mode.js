/* Live Split-Screen Wipe / Compare Mode for fractals.desync.us viewers.
 * Compares State A (captured left overlay) against live interactive State B
 * across a draggable vertical wipe divider with pointer, touch, and keyboard
 * accessibility. Zero overhead when inactive; clean teardown on unmount.
 * Zero client-side storage. Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { snapshotsFor } from "./snapshots.js?v=47";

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

export function defaultComparePair(slug) {
  const shots = snapshotsFor(slug);
  const a = shots[0] || { id: "overview", name: "State A", state: {} };
  const b = shots[1] || shots[0] || { id: "detail", name: "State B", state: {} };
  return {
    stateA: Object.assign({}, a.state || {}),
    labelA: a.name || "State A",
    stateB: Object.assign({}, b.state || {}),
    labelB: b.name || "State B",
  };
}

export function createCompareController(opts = {}) {
  const slug = opts.slug || "";
  const pair = defaultComparePair(slug);
  const cleanups = [];
  let state = {
    active: false,
    ratio: DEFAULT_WIPE_RATIO,
    stateA: Object.assign({}, pair.stateA),
    labelA: pair.labelA,
    stateB: Object.assign({}, pair.stateB),
    labelB: pair.labelB,
  };

  function getState() {
    return {
      active: state.active,
      ratio: state.ratio,
      stateA: Object.assign({}, state.stateA),
      labelA: state.labelA,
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
    state.stateA = Object.assign({}, nextState || {});
    state.labelA = label || "Custom A";
    return getState();
  }

  function captureB(nextState, label) {
    state.stateB = Object.assign({}, nextState || {});
    state.labelB = label || "Custom B";
    return getState();
  }

  function swap() {
    const tmpS = state.stateA;
    const tmpL = state.labelA;
    state.stateA = state.stateB;
    state.labelA = state.labelB;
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
    if (tagA) tagA.textContent = "A: " + st.labelA;
    if (tagB) tagB.textContent = "B: " + st.labelB + " (live)";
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
      toggleBtn.textContent = "[ compare: ON ]";
    }

    overlayAbort = new AbortController();
    const ovSig = overlayAbort.signal;

    overlay = document.createElement("div");
    overlay.className = "compare-overlay";
    overlay.id = "compareOverlay";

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
    handle.setAttribute("aria-label", "Split-screen compare divider");
    handle.setAttribute("aria-valuemin", String(Math.round(MIN_WIPE_RATIO * 100)));
    handle.setAttribute("aria-valuemax", String(Math.round(MAX_WIPE_RATIO * 100)));
    handle.setAttribute("aria-valuenow", String(Math.round(DEFAULT_WIPE_RATIO * 100)));
    handle.textContent = "<|>";
    divider.appendChild(handle);
    overlay.appendChild(divider);

    const bar = document.createElement("div");
    bar.className = "compare-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Compare mode controls");
    bar.innerHTML =
      '<button type="button" class="btn" data-cmp="set-a" title="Capture current live view as State A">[ set A ]</button>' +
      '<button type="button" class="btn" data-cmp="set-b" title="Record current live parameters as State B">[ set B ]</button>' +
      '<button type="button" class="btn" data-cmp="swap" title="Swap State A and State B">[ swap A/B ]</button>' +
      '<button type="button" class="btn" data-cmp="exit" title="Exit split-screen compare mode">[ exit compare ]</button>';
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
        // Capture current live State B into left overlay, then apply previous State A live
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

    // Initialize default pair: render State A -> capture into left canvas -> apply State B live
    const initPair = ctrl.getState();
    applyState(initPair.stateA);
    stopPending();
    cancelPending = nextFrames(3, () => {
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
