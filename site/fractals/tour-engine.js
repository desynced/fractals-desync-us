/* Shared interactive tour engine for fractals.desync.us.
 * Three strictly separated state slices:
 *   mathematical: model, camera, ART/MATH/DEBUG, shader config
 *   presentation: tourId, step, caption, Presenter Mode, checkpoints
 *   transition: from/to, startTime, durationMs, easing, rafId, cancelToken
 * Presentation and transition never enter [ copy recipe ] JSON or URL hashes.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { getActiveHashState } from "./hash-state.js?v=78";
import { stepsFor, tourFor } from "./tours-data.js?v=78";

export const MORPH_MS = 1200;
export const PHASE_PROMPT = 0;
export const PHASE_MANIPULATE = 1;
export const PHASE_REVEAL = 2;

const PI = Math.PI;
const TAU = PI * 2;

const ANGULAR_KEYS = {
  yawOff: 1, pitchOff: 1, morph: 1, alphaPhase: 1,
  rotXW: 1, rotYW: 1, rotZW: 1,
};

const LOG_KEYS = { zoom: 1 };

const DISCRETE_TYPES = { int: 1, bool: 1, invbool: 1, color: 1, str: 1 };

let engine = null;

function currentSlug() {
  const path = (location.pathname || "").replace(/\/+$/, "");
  const leaf = path.split("/").pop() || "";
  return leaf.replace(/\.html$/i, "");
}

function currentHash() {
  return (location.hash || "").replace(/^#/, "");
}

function prefersReducedMotion() {
  try {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (_) {
    return false;
  }
}

function isEditableTarget(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT" || tag === "INPUT") return true;
  if (el.isContentEditable) return true;
  return false;
}

function clamp01(u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return u;
}

function easeInOut(u) {
  u = clamp01(u);
  return 0.5 - 0.5 * Math.cos(PI * u);
}

function lerp(a, b, u) {
  return a + (b - a) * u;
}

function shortestDelta(a, b) {
  return ((b - a + PI) % TAU + TAU) % TAU - PI;
}

function lerpAngle(a, b, u) {
  return a + shortestDelta(a, b) * u;
}

function lerpLog(a, b, u) {
  const aa = Number(a);
  const bb = Number(b);
  if (!(aa > 0) || !(bb > 0)) return lerp(aa, bb, u);
  return Math.exp(lerp(Math.log(aa), Math.log(bb), u));
}

function yawPitchToQuat(yaw, pitch) {
  const hy = yaw * 0.5;
  const hp = pitch * 0.5;
  const cy = Math.cos(hy), sy = Math.sin(hy);
  const cp = Math.cos(hp), sp = Math.sin(hp);
  return { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp };
}

function quatToYawPitch(q) {
  const sinp = 2 * (q.w * q.x - q.z * q.y);
  const pitch = Math.abs(sinp) >= 1 ? Math.sign(sinp) * (PI / 2) : Math.asin(sinp);
  const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
  return { yaw, pitch };
}

function slerpQuat(a, b, u) {
  let ax = a.x, ay = a.y, az = a.z, aw = a.w;
  let bx = b.x, by = b.y, bz = b.z, bw = b.w;
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    bx = -bx; by = -by; bz = -bz; bw = -bw; dot = -dot;
  }
  if (dot > 0.9995) {
    const x = ax + (bx - ax) * u;
    const y = ay + (by - ay) * u;
    const z = az + (bz - az) * u;
    const w = aw + (bw - aw) * u;
    const n = Math.hypot(x, y, z, w) || 1;
    return { x: x / n, y: y / n, z: z / n, w: w / n };
  }
  const theta = Math.acos(Math.min(1, dot));
  const s = Math.sin(theta);
  const wa = Math.sin((1 - u) * theta) / s;
  const wb = Math.sin(u * theta) / s;
  return { x: ax * wa + bx * wb, y: ay * wa + by * wb, z: az * wa + bz * wb, w: aw * wa + bw * wb };
}

function classifyKey(field) {
  if (!field) return "discrete";
  const t = field.type || "num";
  if (DISCRETE_TYPES[t]) return "discrete";
  if (t === "int") return "discrete";
  if (LOG_KEYS[field.key]) return "log";
  if (field.key === "phase") {
    const span = (field.max != null && field.min != null) ? (field.max - field.min) : 1;
    return span > 3 ? "angle" : "scalar";
  }
  if (ANGULAR_KEYS[field.key]) return "angle";
  if (field.key === "view" || field.key === "preset" || field.key === "prime" ||
      field.key === "nIdx" || field.key === "seed" || field.key === "querySeed" ||
      field.key === "decoder" || field.key === "cam" || field.key === "pal" ||
      field.key === "qual" || field.key === "mode" || field.key === "group" ||
      field.key === "mat" || field.key === "foldFocus" || field.key === "fraudIdx" ||
      field.key === "ss" || field.key === "viz" || field.key === "sym" ||
      field.key === "maxIter" || field.key === "errT" || field.key === "depth" ||
      field.key === "bIdx") {
    return "discrete";
  }
  return "scalar";
}

function cloneMath(src) {
  const out = {};
  if (!src) return out;
  Object.keys(src).forEach((k) => { out[k] = src[k]; });
  return out;
}

function stepHash(step) {
  let next = step && step.hash ? String(step.hash).replace(/^#/, "") : "";
  const mode = step && step.mode;
  if (mode === 1 || mode === 2) {
    next = next ? next + "&vm=" + mode : "vm=" + mode;
  } else if (step && step.mode === 0) {
    next = next ? next + "&vm=0" : "vm=0";
  }
  return next;
}

function applyDestHash(hash) {
  const next = hash ? String(hash).replace(/^#/, "") : "";
  const have = currentHash();
  if (have === next) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    return;
  }
  if (!next) {
    try { history.replaceState(history.state, "", location.pathname + location.search); } catch (_) {}
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    return;
  }
  location.hash = next;
}

function mixMath(fromState, toState, fields, u) {
  const out = cloneMath(toState);
  const e = easeInOut(u);
  const fieldMap = {};
  for (let i = 0; i < fields.length; i++) fieldMap[fields[i].key] = fields[i];

  const yawKey = ("yawOff" in fromState || "yawOff" in toState) ? "yawOff" : null;
  const pitKey = ("pitchOff" in fromState || "pitchOff" in toState) ? "pitchOff" : null;
  if (yawKey && pitKey) {
    const qa = yawPitchToQuat(Number(fromState[yawKey]) || 0, Number(fromState[pitKey]) || 0);
    const qb = yawPitchToQuat(Number(toState[yawKey]) || 0, Number(toState[pitKey]) || 0);
    const yp = quatToYawPitch(slerpQuat(qa, qb, e));
    out[yawKey] = yp.yaw;
    out[pitKey] = yp.pitch;
  }

  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    const key = f.key;
    if (yawKey && (key === yawKey || key === pitKey)) continue;
    const kind = classifyKey(f);
    const a = fromState[key];
    const b = toState[key];
    if (kind === "discrete") {
      out[key] = b;
      continue;
    }
    if (typeof a !== "number" || typeof b !== "number") {
      out[key] = b;
      continue;
    }
    if (kind === "log") out[key] = lerpLog(a, b, e);
    else if (kind === "angle") out[key] = lerpAngle(a, b, e);
    else out[key] = lerp(a, b, e);
  }
  if (toState.vm != null) {
    out.vm = u <= 0 ? (toState.vm | 0) : (toState.vm | 0);
  }
  return out;
}

function emptyPresentation(tourId) {
  return {
    tourId: tourId || "",
    stepIndex: -1,
    caption: "",
    presenter: false,
    checkpointPrompt: "",
    checkpointSelection: -1,
    checkpointReveal: false,
    phase: PHASE_PROMPT,
    dismissed: false,
  };
}

function emptyTransition() {
  return {
    fromState: null,
    toState: null,
    startTime: 0,
    durationMs: MORPH_MS,
    easing: "ease-in-out",
    rafId: 0,
    timeoutId: 0,
    cancelToken: 0,
    destHash: "",
  };
}

export function createTourEngine(host, opts) {
  const signal = opts && opts.signal;
  const slug = (opts && opts.slug) || currentSlug();
  const tour = tourFor(slug);
  const steps = stepsFor(slug);
  if (!host || !steps.length) return null;

  const math = { snapshot: null };
  const presentation = emptyPresentation(tour && tour.id ? tour.id : slug);
  const transition = emptyTransition();

  let applying = false;
  let root = null;

  function hs() {
    return getActiveHashState();
  }

  function readMath() {
    const state = hs();
    return state && state.snapshot ? state.snapshot() : {};
  }

  function cancelMorph() {
    transition.cancelToken += 1;
    if (transition.rafId) {
      cancelAnimationFrame(transition.rafId);
      transition.rafId = 0;
    }
    if (transition.timeoutId) {
      clearTimeout(transition.timeoutId);
      transition.timeoutId = 0;
    }
    const state = hs();
    if (state && state.pauseWrites) state.pauseWrites(false);
    applying = false;
  }

  function settleExact(toState, destHash) {
    const state = hs();
    if (state && state.pauseWrites) state.pauseWrites(false);
    applyDestHash(destHash);
    math.snapshot = readMath();
    if (toState && math.snapshot) {
      // Hash decode is the source of truth for the destination preset.
    }
    transition.fromState = null;
    transition.toState = cloneMath(math.snapshot);
    transition.rafId = 0;
    applying = false;
  }

  function startMorph(toState, destHash) {
    cancelMorph();
    const token = transition.cancelToken;
    const state = hs();
    const fields = (state && state.fields) || [];
    const fromState = readMath();
    transition.fromState = cloneMath(fromState);
    transition.toState = cloneMath(toState);
    transition.destHash = destHash || "";
    transition.durationMs = MORPH_MS;
    transition.startTime = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    math.snapshot = cloneMath(fromState);

    const reduce = prefersReducedMotion();
    if (reduce || !state || !state.applyLive) {
      if (state && state.applyLive) {
        const snap = cloneMath(toState);
        snap.vm = toState.vm | 0;
        state.applyLive(snap);
      }
      settleExact(toState, destHash);
      return;
    }

    applying = true;
    if (state.pauseWrites) state.pauseWrites(true);

    const first = mixMath(fromState, toState, fields, 0);
    first.vm = toState.vm | 0;
    state.applyLive(first);

    function frame(now) {
      if (token !== transition.cancelToken) return;
      const t = now - transition.startTime;
      const u = transition.durationMs <= 0 ? 1 : t / transition.durationMs;
      if (u >= 1) {
        transition.rafId = 0;
        if (transition.timeoutId) {
          clearTimeout(transition.timeoutId);
          transition.timeoutId = 0;
        }
        settleExact(toState, destHash);
        paint();
        return;
      }
      const mixed = mixMath(fromState, toState, fields, u);
      mixed.vm = toState.vm | 0;
      state.applyLive(mixed);
      math.snapshot = mixed;
      transition.rafId = requestAnimationFrame(frame);
    }
    transition.rafId = requestAnimationFrame(frame);
    transition.timeoutId = setTimeout(() => {
      if (token !== transition.cancelToken) return;
      transition.timeoutId = 0;
      if (transition.rafId) {
        cancelAnimationFrame(transition.rafId);
        transition.rafId = 0;
      }
      settleExact(toState, destHash);
      paint();
    }, MORPH_MS + 48);
  }

  function destForStep(step) {
    const hash = stepHash(step);
    const state = hs();
    if (state && state.captureHash) return { hash, math: state.captureHash(hash) };
    return { hash, math: readMath() };
  }

  function checkpointOf(step) {
    return step && step.check ? step.check : null;
  }

  function paint() {
    if (!root) return;
    const step = presentation.stepIndex >= 0 ? steps[presentation.stepIndex] : null;
    const check = checkpointOf(step);
    root.querySelectorAll("[data-tour]").forEach((b) => {
      const on = Number(b.dataset.tour) === presentation.stepIndex;
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("active", on);
    });
    const caption = root.querySelector("#tourCaption");
    const caveat = root.querySelector("#tourCaveat");
    const box = root.querySelector("#tourCheck");
    const prompt = root.querySelector("#tourCheckPrompt");
    const choices = root.querySelector("#tourCheckChoices");
    const why = root.querySelector("#tourCheckWhy");
    const phaseEl = root.querySelector("#tourPhase");
    const presenterBtn = root.querySelector("#tourPresenterBtn");
    const overlay = document.getElementById("tourPresenterOverlay");

    if (caption) {
      if (presentation.stepIndex >= 0 && step) {
        caption.hidden = false;
        caption.textContent = presentation.caption;
      } else {
        caption.hidden = true;
        caption.textContent = "";
      }
    }
    const caveatText = (step && step.caveat) || (tour && tour.caveat) || "";
    if (caveat) {
      if (presentation.stepIndex >= 0 && caveatText) {
        caveat.hidden = false;
        caveat.textContent = caveatText;
      } else {
        caveat.hidden = true;
        caveat.textContent = "";
      }
    }
    if (box) {
      const showCheck = !!(check && presentation.stepIndex >= 0);
      box.hidden = !showCheck;
      if (showCheck) {
        if (prompt) prompt.textContent = check.prompt;
        if (choices) {
          const showChoices = presentation.phase !== PHASE_MANIPULATE || !presentation.presenter;
          choices.hidden = presentation.presenter && presentation.phase === PHASE_MANIPULATE;
          // Preserve the focused node across the Predict and Manipulate phases.
          const labels = showChoices ? (check.choices || []) : [];
          while (choices.children.length > labels.length) {
            choices.removeChild(choices.lastElementChild);
          }
          labels.forEach((label, i) => {
            let btn = choices.children[i];
            if (!btn) {
              btn = document.createElement("button");
              btn.type = "button";
              btn.dataset.check = String(i);
              choices.appendChild(btn);
            }
            if (btn.textContent !== label) btn.textContent = label;
            const selected = presentation.checkpointSelection === i;
            btn.classList.toggle("active", selected);
            btn.setAttribute("aria-pressed", String(selected));
          });
        }
        if (why) {
          const showWhy = presentation.checkpointReveal || presentation.phase === PHASE_REVEAL;
          why.hidden = !showWhy;
          why.textContent = showWhy ? check.reveal : "";
        }
        const revealBtn = root.querySelector("#tourRevealBtn");
        if (revealBtn) revealBtn.hidden = presentation.presenter || presentation.checkpointReveal;
      }
    }
    if (phaseEl) {
      if (presentation.stepIndex < 0) phaseEl.textContent = "";
      else if (!check) phaseEl.textContent = "Step " + (presentation.stepIndex + 1) + " / " + steps.length;
      else if (presentation.phase === PHASE_PROMPT) phaseEl.textContent = "Predict";
      else if (presentation.phase === PHASE_MANIPULATE) phaseEl.textContent = "Manipulate";
      else phaseEl.textContent = "Check";
    }
    if (presenterBtn) {
      presenterBtn.setAttribute("aria-pressed", String(!!presentation.presenter));
      presenterBtn.classList.toggle("active", !!presentation.presenter);
      presenterBtn.textContent = presentation.presenter ? "[ Presenter on ]" : "[ Presenter ]";
    }
    document.documentElement.classList.toggle("presenter-mode", !!presentation.presenter);
    document.body.classList.toggle("presenter-mode", !!presentation.presenter);
    host.classList.toggle("presenter-mode", !!presentation.presenter);
    if (overlay) {
      overlay.hidden = !presentation.presenter || presentation.stepIndex < 0;
      const oc = overlay.querySelector("#tourPresenterCaption");
      const ok = overlay.querySelector("#tourPresenterCaveat");
      const op = overlay.querySelector("#tourPresenterPrompt");
      const ow = overlay.querySelector("#tourPresenterWhy");
      if (oc) oc.textContent = presentation.caption || "";
      if (ok) {
        ok.hidden = !caveatText || presentation.stepIndex < 0;
        ok.textContent = caveatText;
      }
      if (op) {
        const showP = !!(check && presentation.phase === PHASE_PROMPT);
        op.hidden = !showP;
        op.textContent = showP ? check.prompt : "";
      }
      if (ow) {
        const showW = !!(check && (presentation.checkpointReveal || presentation.phase === PHASE_REVEAL));
        ow.hidden = !showW;
        ow.textContent = showW ? check.reveal : "";
      }
    }
    const bar = root.querySelector(".tour-bar");
    if (bar) bar.hidden = presentation.dismissed;
    if (caption && presentation.dismissed) caption.hidden = true;
    if (caveat && presentation.dismissed) caveat.hidden = true;
    if (box && presentation.dismissed) box.hidden = true;
    const reopen = root.querySelector("#tourReopen");
    if (reopen) reopen.hidden = !presentation.dismissed;
    root.classList.toggle("dismissed", presentation.dismissed);
    root.classList.toggle("presenter", !!presentation.presenter);
  }

  function setStepPresentation(i, phase) {
    const step = steps[i];
    presentation.stepIndex = i;
    presentation.caption = step ? step.caption : "";
    presentation.checkpointPrompt = step && step.check ? step.check.prompt : "";
    presentation.checkpointSelection = -1;
    presentation.checkpointReveal = false;
    presentation.phase = phase == null ? PHASE_PROMPT : phase;
    presentation.dismissed = false;
  }

  function go(i, phase) {
    const step = steps[i];
    if (!step) return;
    setStepPresentation(i, phase);
    const dest = destForStep(step);
    startMorph(dest.math, dest.hash);
    paint();
  }

  function returnToStep() {
    if (presentation.stepIndex < 0) {
      go(0);
      return;
    }
    const step = steps[presentation.stepIndex];
    if (!step) return;
    const dest = destForStep(step);
    startMorph(dest.math, dest.hash);
    paint();
  }

  function advancePresenter() {
    if (presentation.stepIndex < 0) {
      go(0, PHASE_PROMPT);
      return;
    }
    const step = steps[presentation.stepIndex];
    const check = checkpointOf(step);
    if (check && presentation.phase === PHASE_PROMPT) {
      presentation.phase = PHASE_MANIPULATE;
      paint();
      return;
    }
    if (check && presentation.phase === PHASE_MANIPULATE) {
      presentation.phase = PHASE_REVEAL;
      presentation.checkpointReveal = true;
      paint();
      return;
    }
    if (presentation.stepIndex < steps.length - 1) go(presentation.stepIndex + 1, PHASE_PROMPT);
  }

  function retreatPresenter() {
    if (presentation.stepIndex < 0) return;
    const step = steps[presentation.stepIndex];
    const check = checkpointOf(step);
    if (check && presentation.phase === PHASE_REVEAL) {
      presentation.phase = PHASE_MANIPULATE;
      presentation.checkpointReveal = false;
      paint();
      return;
    }
    if (check && presentation.phase === PHASE_MANIPULATE) {
      presentation.phase = PHASE_PROMPT;
      paint();
      return;
    }
    if (presentation.stepIndex > 0) go(presentation.stepIndex - 1, PHASE_PROMPT);
  }

  function next() {
    if (presentation.presenter) {
      advancePresenter();
      return;
    }
    if (presentation.stepIndex < 0) go(0);
    else if (presentation.stepIndex < steps.length - 1) go(presentation.stepIndex + 1);
  }

  function prev() {
    if (presentation.presenter) {
      retreatPresenter();
      return;
    }
    if (presentation.stepIndex > 0) go(presentation.stepIndex - 1);
  }

  function setPresenter(on) {
    const hashBefore = currentHash();
    const recipeBefore = hs() && hs().snapshot ? JSON.stringify(hs().snapshot()) : "";
    presentation.presenter = !!on;
    paint();
    const hashAfter = currentHash();
    const recipeAfter = hs() && hs().snapshot ? JSON.stringify(hs().snapshot()) : "";
    if (hashBefore !== hashAfter || recipeBefore !== recipeAfter) {
      // Presentation must not rewrite mathematical hashes. Restore if a
      // chrome side effect moved them.
      if (hashBefore !== hashAfter) {
        try {
          history.replaceState(history.state, "", location.pathname + location.search + (hashBefore ? "#" + hashBefore : ""));
        } catch (_) {}
      }
    }
  }

  function togglePresenter() {
    setPresenter(!presentation.presenter);
  }

  function selectChoice(i) {
    presentation.checkpointSelection = i;
    if (!presentation.presenter) presentation.phase = PHASE_MANIPULATE;
    paint();
  }

  function revealWhy() {
    const moveFocus = document.activeElement === root.querySelector("#tourRevealBtn");
    presentation.checkpointReveal = true;
    presentation.phase = PHASE_REVEAL;
    paint();
    const why = root.querySelector("#tourCheckWhy");
    if (moveFocus && why && !why.hidden) why.focus();
  }

  function setDismissed(v) {
    presentation.dismissed = !!v;
    if (presentation.dismissed) cancelMorph();
    paint();
  }

  function onUserCancel() {
    if (!transition.rafId && !applying) return;
    cancelMorph();
    math.snapshot = readMath();
  }

  function mountDom() {
    root = host.querySelector("#guidedTour");
    if (!root) {
      root = document.createElement("div");
      root.id = "guidedTour";
      root.className = "guided-tour";
      root.setAttribute("role", "region");
      root.setAttribute("aria-label", "Guided tour");
      host.appendChild(root);
    }
    let buttons = "";
    for (let i = 0; i < steps.length; i++) {
      if (i) buttons += '<span class="tour-sep">|</span>';
      buttons += '<button type="button" data-tour="' + i + '" aria-label="Tour step ' + (i + 1) + ' of ' + steps.length + '">' + (i + 1) + "</button>";
    }
    root.innerHTML =
      '<div class="tour-bar">' +
        '<span class="tour-kicker">Tour:</span>' +
        buttons +
        '<span class="tour-phase" id="tourPhase"></span>' +
        '<button type="button" id="tourReturnBtn" title="Return to Step">[ Return to Step ]</button>' +
        '<button type="button" id="tourPresenterBtn" aria-pressed="false">[ Presenter ]</button>' +
        '<button type="button" class="tour-x" data-tour-x="1" title="Dismiss tour" aria-label="Dismiss tour">x</button>' +
      "</div>" +
      '<p class="tour-caption" id="tourCaption" hidden></p>' +
      '<p class="tour-caveat" id="tourCaveat" hidden></p>' +
      '<div class="tour-check" id="tourCheck" hidden>' +
        '<p class="tour-check-prompt" id="tourCheckPrompt"></p>' +
        '<div class="tour-check-choices" id="tourCheckChoices"></div>' +
        '<button type="button" id="tourRevealBtn">[ reveal why ]</button>' +
        '<p class="tour-check-why" id="tourCheckWhy" tabindex="-1" hidden></p>' +
      "</div>" +
      '<button type="button" class="tour-reopen" id="tourReopen" hidden>[ Tour ]</button>';

    let overlay = document.getElementById("tourPresenterOverlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "tourPresenterOverlay";
      overlay.className = "tour-presenter-overlay";
      overlay.hidden = true;
      overlay.innerHTML =
        '<p class="tour-presenter-caption" id="tourPresenterCaption"></p>' +
        '<p class="tour-presenter-caveat" id="tourPresenterCaveat" hidden></p>' +
        '<p class="tour-presenter-prompt" id="tourPresenterPrompt" hidden></p>' +
        '<p class="tour-presenter-why" id="tourPresenterWhy" hidden></p>';
      host.appendChild(overlay);
    }
  }

  function onKey(e) {
    if (e.repeat) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
    const tourLive = presentation.stepIndex >= 0 || presentation.presenter || !presentation.dismissed;
    if (!tourLive) return;
    const key = e.key;
    if (key === "p" || key === "P") {
      if (presentation.stepIndex < 0 && !presentation.presenter) return;
      e.preventDefault();
      e.stopPropagation();
      togglePresenter();
      return;
    }
    const fwd = key === "PageDown" || key === "ArrowRight";
    const back = key === "PageUp" || key === "ArrowLeft";
    if (!fwd && !back) return;
    if (!presentation.presenter && presentation.stepIndex < 0 && key.indexOf("Arrow") === 0) return;
    if (presentation.presenter || presentation.stepIndex >= 0 || key === "PageDown" || key === "PageUp") {
      e.preventDefault();
      e.stopPropagation();
      if (fwd) next();
      else prev();
    }
  }

  mountDom();

  const on = (target, type, fn, o) => {
    if (!target) return;
    target.addEventListener(type, fn, signal ? Object.assign({ signal }, o || {}) : o);
  };

  // A new URL (including Back or Forward) supersedes an unfinished tour.
  // settleExact can dispatch hashchange synchronously for an empty hash.
  on(window, "hashchange", () => {
    if (applying && location.hash.slice(1) !== transition.destHash) onUserCancel();
  });

  on(root, "click", (e) => {
    const x = e.target.closest("[data-tour-x]");
    if (x) { setDismissed(true); return; }
    if (e.target.closest("#tourReopen")) { setDismissed(false); return; }
    if (e.target.closest("#tourReturnBtn")) { returnToStep(); return; }
    if (e.target.closest("#tourPresenterBtn")) { togglePresenter(); return; }
    if (e.target.closest("#tourRevealBtn")) { revealWhy(); return; }
    const choice = e.target.closest("[data-check]");
    if (choice) { selectChoice(Number(choice.dataset.check)); return; }
    const btn = e.target.closest("[data-tour]");
    if (btn) go(Number(btn.dataset.tour));
  });

  const canvas = host.querySelector("canvas");
  on(canvas, "pointerdown", () => { if (!applying) return; onUserCancel(); });
  on(host, "pointerdown", (e) => {
    if (!applying) return;
    if (e.target.closest("#guidedTour") || e.target.closest("#tourPresenterOverlay")) return;
    if (e.target.closest("input, textarea, select, button, [data-range]")) onUserCancel();
  });
  on(host, "input", (e) => {
    if (e.target && e.target.closest && e.target.closest("#guidedTour")) return;
    onUserCancel();
  });
  on(host, "change", (e) => {
    if (e.target && e.target.closest && e.target.closest("#guidedTour")) return;
    onUserCancel();
  });

  window.addEventListener("keydown", onKey, signal ? { capture: true, signal } : { capture: true });

  if (signal) {
    signal.addEventListener("abort", () => {
      cancelMorph();
      presentation.presenter = false;
      document.documentElement.classList.remove("presenter-mode");
      document.body.classList.remove("presenter-mode");
      host.classList.remove("presenter-mode");
      const overlay = document.getElementById("tourPresenterOverlay");
      if (overlay) overlay.remove();
      if (engine === api) engine = null;
      if (window.fractalsTour === api) window.fractalsTour = null;
    });
  }

  const api = {
    go, next, prev, returnToStep, togglePresenter, setPresenter, cancelMorph,
    revealWhy, selectChoice,
    active: () => presentation.stepIndex >= 0 || presentation.presenter,
    handlesKey: () => true,
    mathState: () => cloneMath(math.snapshot || readMath()),
    presentationState: () => cloneMath(presentation),
    transitionState: () => ({
      fromState: cloneMath(transition.fromState),
      toState: cloneMath(transition.toState),
      startTime: transition.startTime,
      durationMs: transition.durationMs,
      easing: transition.easing,
      rafId: transition.rafId,
      cancelToken: transition.cancelToken,
    }),
    classifyKey,
    steps,
    tour,
    morphing: () => !!(transition.rafId || transition.timeoutId),
  };

  engine = api;
  window.fractalsTour = api;
  paint();
  return api;
}

export function getTourEngine() {
  return engine;
}

export function tourPresentationKeys() {
  return [
    "tourId", "stepIndex", "caption", "presenter",
    "checkpointPrompt", "checkpointSelection", "checkpointReveal", "phase",
  ];
}
