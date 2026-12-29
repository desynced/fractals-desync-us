/* Shared URL hash state for the fractals.desync.us viewers.
 * Each viewer declares its fields (state key, short hash key, type, precision).
 * - decode(): read the hash on mount and on hashchange (missing keys reset to defaults)
 * - watch(): a Proxy around the viewer's state that schedules a debounced
 *   history.replaceState whenever a field changes, so dragging sliders or
 *   orbiting never adds history entries. Default values are omitted.
 * - bindCopy(): wires the [ copy link ] button (flush, copy, show [ copied ]).
 * - playback (anim) is encoded against the device-independent default of
 *   playing, so a paused view is always written to the link. Opening a link
 *   on a device that prefers reduced motion starts paused. A link that
 *   carries hash state keeps its speed and breath settings there.
 * - clk=t stores the animation clock of a paused view whose camera moves
 *   with time, so a reopened view keeps the same camera angle.
 * - vm=1 / vm=2 serialize MATH / DEBUG view mode; ART omits vm (or vm=0).
 * - applyLive() / captureHash() support tour morphs without writing presentation
 *   state into the mathematical URL hash.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

// Matches isViewClock in recipe.js.
function isViewClock(v) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e7;
}

let visModeHook = null;
let activeHashState = null;

export function bindVisModeHash(hook) {
  visModeHook = hook || null;
}

export function scheduleActiveHash() {
  if (activeHashState) activeHashState.schedule();
}

function currentVisMode() {
  if (!visModeHook || typeof visModeHook.get !== "function") return 0;
  const m = visModeHook.get() | 0;
  return m === 1 || m === 2 ? m : 0;
}

function applyVisModeFromHash(map) {
  if (!visModeHook || typeof visModeHook.set !== "function") return;
  let m = 0;
  if (map && (map.vm === "1" || map.vm === "2")) m = Number(map.vm);
  visModeHook.set(m);
}

function currentHash() {
  return (location.hash || "").replace(/^#/, "");
}

function parseHash(src) {
  const map = {};
  const h = src == null ? currentHash() : String(src).replace(/^#/, "");
  if (!h) return map;
  h.split("&").forEach((kv) => {
    if (!kv) return;
    const i = kv.indexOf("=");
    let k = i < 0 ? kv : kv.slice(0, i);
    let v = i < 0 ? "" : kv.slice(i + 1);
    try { k = decodeURIComponent(k); v = decodeURIComponent(v.replace(/\+/g, "%20")); } catch (_) {}
    if (k && !(k in map)) map[k] = v;
  });
  return map;
}

// Lossless number serialization: the shortest decimal that round-trips to the
// exact same IEEE-754 double. Rounding belongs to display text only.
export function fmtNum(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "0";
  return n === 0 ? "0" : String(n);
}

// Periodic camera yaw (radians). Values inside the declared range are kept
// bit-for-bit; multi-turn values wrap modulo 2*pi so the view is preserved.
export function wrapYaw(v, lo, hi) {
  if (typeof v !== "number" || !Number.isFinite(v)) return v;
  if ((lo == null || v >= lo) && (hi == null || v <= hi)) return v;
  const tau = 2 * Math.PI;
  let w = v % tau;
  if (w > Math.PI) w -= tau;
  else if (w < -Math.PI) w += tau;
  return w;
}

export function isPeriodicYaw(f) {
  return !!f && (f.key === "yawOff" || f.periodic === true);
}

function clamp(v, lo, hi) {
  if (lo != null && v < lo) v = lo;
  if (hi != null && v > hi) v = hi;
  return v;
}

function prefersReducedMotion() {
  try {
    return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (_) {
    return false;
  }
}

export function createHashState(opts) {
  const fields = opts.fields;
  const defaults = opts.defaults;
  const delay = opts.delay || 200;
  const keys = new Set(fields.map((f) => f.key));
  const periodic = new Map(fields.filter(isPeriodicYaw).map((f) => [f.key, f]));
  let timer = 0;
  let pending = false;
  let disposed = false;
  let onHashChange = null;
  let liveApply = null;
  let liveApplying = false;
  let writesPaused = false;
  let lastMap = {};

  function fieldRaw(map, f) {
    if (f.hash in map) return map[f.hash];
    for (const a of f.alias || []) if (a in map) return map[a];
    return undefined;
  }

  function pausedClock() {
    if (!opts.clock) return 0;
    const state = opts.getState();
    const moving = !!state.anim && (typeof state.speed !== "number" || state.speed > 0) && !(opts.clock.held && opts.clock.held());
    const t = opts.clock.get();
    return !moving && isViewClock(t) ? t : 0;
  }

  function setClock(t) {
    if (opts.clock) opts.clock.set(isViewClock(t) ? t : 0);
  }

  function encode() {
    const state = opts.getState();
    const parts = [];
    for (const f of fields) {
      const v = state[f.key];
      // fallback(state) is what a missing key decodes to when afterDecode
      // derives it from another field (for example a preset zoom).
      const fb = typeof f.fallback === "function" ? f.fallback(state) : undefined;
      const d = f.key === "anim" ? true : fb !== undefined ? fb : defaults[f.key];
      const t = f.type || "num";
      if (t === "bool") {
        if (!!v !== !!d) parts.push(f.hash + "=" + (v ? "1" : "0"));
      } else if (t === "invbool") {
        // stored inverted, e.g. p=1 means paused while the state key is "anim"
        if (!!v !== !!d) parts.push(f.hash + "=" + (v ? "0" : "1"));
      } else if (t === "color") {
        const a = String(v || "").replace("#", "").toUpperCase();
        const b = String(d || "").replace("#", "").toUpperCase();
        if (a !== b) parts.push(f.hash + "=" + a);
      } else if (t === "str") {
        const a = String(v == null ? "" : v);
        const b = String(d == null ? "" : d);
        if (a !== b) parts.push(f.hash + "=" + encodeURIComponent(a));
      } else if (t === "int") {
        if (Math.round(v) !== Math.round(d)) parts.push(f.hash + "=" + String(Math.round(v)));
      } else {
        const val = isPeriodicYaw(f) ? wrapYaw(v, f.min, f.max) : v;
        if (val !== d && fmtNum(val) !== fmtNum(d)) parts.push(f.hash + "=" + encodeURIComponent(fmtNum(val)));
      }
    }
    const t = pausedClock();
    if (t > 0) parts.push("clk=" + encodeURIComponent(fmtNum(t)));
    const vm = currentVisMode();
    if (vm) parts.push("vm=" + vm);
    return parts.join("&");
  }

  // Apply a hash map to state. Every field starts from its default so a
  // hash that drops a key restores that key's default.
  function decode(hashSrc) {
    if (liveApplying) return lastMap;
    const state = opts.getState();
    const map = parseHash(hashSrc);
    lastMap = map;
    for (const f of fields) state[f.key] = hashDefault(f);
    for (const f of fields) {
      const raw = fieldRaw(map, f);
      if (raw === undefined) continue;
      const t = f.type || "num";
      if (t === "bool") {
        state[f.key] = raw === "1" || raw === "true";
      } else if (t === "invbool") {
        state[f.key] = !(raw === "1" || raw === "true");
      } else if (t === "color") {
        const c = raw.replace(/^#/, "");
        if (/^[0-9a-fA-F]{6}$/.test(c)) state[f.key] = "#" + c.toUpperCase();
      } else if (t === "str") {
        state[f.key] = String(raw);
      } else {
        const n = parseFloat(raw);
        if (!Number.isFinite(n)) continue;
        let v = isPeriodicYaw(f) ? wrapYaw(n, f.min, f.max) : clamp(n, f.min, f.max);
        if (t === "int") v = Math.round(v);
        state[f.key] = v;
      }
    }
    if (opts.afterDecode) opts.afterDecode(map);
    if (keys.has("anim") && (opts.reducedMotion || prefersReducedMotion())) state.anim = false;
    if (opts.clock) {
      if ("clk" in map) setClock(Number(map.clk));
      else if (!state.anim || (opts.clock.held && opts.clock.held())) setClock(0);
    }
    applyVisModeFromHash(map);
    return map;
  }

  function snapshot() {
    const state = opts.getState();
    const out = {};
    for (const f of fields) out[f.key] = state[f.key];
    out.vm = currentVisMode();
    return out;
  }

  function restoreSnapshot(snap) {
    if (!snap) return;
    const state = opts.getState();
    for (const f of fields) {
      if (f.key in snap) state[f.key] = snap[f.key];
    }
    if (visModeHook && typeof visModeHook.set === "function" && snap.vm != null) {
      visModeHook.set(snap.vm | 0);
    }
  }

  // anim omitted from a hash means playing on any device.
  function hashDefault(f) {
    return f.key === "anim" ? true : defaults[f.key];
  }

  function decodeSilent(hashSrc) {
    const state = opts.getState();
    const map = parseHash(hashSrc);
    for (const f of fields) state[f.key] = hashDefault(f);
    for (const f of fields) {
      const raw = fieldRaw(map, f);
      if (raw === undefined) continue;
      const t = f.type || "num";
      if (t === "bool") {
        state[f.key] = raw === "1" || raw === "true";
      } else if (t === "invbool") {
        state[f.key] = !(raw === "1" || raw === "true");
      } else if (t === "color") {
        const c = raw.replace(/^#/, "");
        if (/^[0-9a-fA-F]{6}$/.test(c)) state[f.key] = "#" + c.toUpperCase();
      } else if (t === "str") {
        state[f.key] = String(raw);
      } else {
        const n = parseFloat(raw);
        if (!Number.isFinite(n)) continue;
        let v = isPeriodicYaw(f) ? wrapYaw(n, f.min, f.max) : clamp(n, f.min, f.max);
        if (t === "int") v = Math.round(v);
        state[f.key] = v;
      }
    }
    if (opts.afterDecode) opts.afterDecode(map);
    if (keys.has("anim") && (opts.reducedMotion || prefersReducedMotion())) state.anim = false;
    return map;
  }

  let changed = false, capturing = false;
  function captureHash(hashSrc) {
    const backup = snapshot();
    const prevPaused = writesPaused;
    writesPaused = true;
    capturing = true;
    const map = decodeSilent(hashSrc == null ? "" : hashSrc);
    const dest = {};
    const state = opts.getState();
    for (const f of fields) dest[f.key] = state[f.key];
    dest.vm = (map && (map.vm === "1" || map.vm === "2")) ? Number(map.vm) : 0;
    restoreSnapshot(backup);
    writesPaused = prevPaused;
    capturing = false;
    return dest;
  }

  function applyLive(values) {
    if (!values) return;
    const state = opts.getState();
    const prevPaused = writesPaused;
    liveApplying = true;
    writesPaused = true;
    try {
      for (const f of fields) {
        if (f.key in values) state[f.key] = values[f.key];
      }
      if (values.vm != null && visModeHook && typeof visModeHook.set === "function") {
        visModeHook.set(values.vm | 0);
      }
      if (liveApply) liveApply();
      try { window.dispatchEvent(new Event("fractals-live-apply")); } catch (_) {}
    } finally {
      liveApplying = false;
      writesPaused = prevPaused;
    }
  }

  function pauseWrites(on) {
    writesPaused = !!on;
    if (writesPaused && timer) {
      clearTimeout(timer);
      timer = 0;
      pending = false;
    }
  }

  function targetURL(q) {
    return location.pathname + location.search + (q ? "#" + q : "");
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = 0; }
    pending = false;
    if (disposed) return "";
    if (writesPaused) return encode();
    const q = encode();
    const want = q ? "#" + q : "";
    const have = location.hash === "#" ? "" : location.hash;
    if (want !== have) {
      try { history.replaceState(history.state, "", targetURL(q)); } catch (_) {}
    }
    return q;
  }

  function schedule() {
    if (disposed || writesPaused) return;
    pending = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; flush(); }, delay);
  }

  // Viewer tools resync paired controls after any state change.
  function notifyChange() {
    if (!api.onChange || changed || capturing) return;
    changed = true;
    queueMicrotask(() => {
      changed = false;
      if (!disposed && api.onChange) api.onChange();
    });
  }

  function watch(state) {
    return new Proxy(state, {
      set(target, key, value) {
        const prev = target[key];
        if (api.exact && key === api.exact.key) value = api.exact.value;
        if (typeof value === "number") {
          const pf = periodic.get(key);
          if (pf) value = wrapYaw(value, pf.min, pf.max);
        }
        const ok = Reflect.set(target, key, value);
        if (prev !== value && keys.has(key)) { schedule(); notifyChange(); }
        return ok;
      },
    });
  }

  function shareURL() {
    const q = encode();
    return location.origin + location.pathname + location.search + (q ? "#" + q : "");
  }

  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { ta.setSelectionRange(0, text.length); } catch (_) {}
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) {}
    ta.remove();
    return ok;
  }

  async function copyLink(btn) {
    flush();
    const url = location.origin + location.pathname + location.search + (location.hash === "#" ? "" : location.hash);
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext !== false) {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch (_) { ok = false; }
    if (!ok) ok = fallbackCopy(url);
    if (btn) {
      btn.textContent = ok ? "[ copied ]" : "[ copy failed ]";
      btn.classList.add("copied");
      clearTimeout(btn._copiedTimer);
      btn._copiedTimer = setTimeout(() => {
        btn.textContent = "[ copy link ]";
        btn.classList.remove("copied");
      }, 1500);
    }
    return ok;
  }

  function bindCopy(btn, signal) {
    if (!btn) return;
    btn.textContent = "[ copy link ]";
    btn.classList.add("copy-link");
    btn.setAttribute("aria-label", "Copy link to this view");
    btn.addEventListener("click", () => { copyLink(btn); }, signal ? { signal } : undefined);
  }

  function listen(apply, signal) {
    liveApply = apply;
    onHashChange = () => {
      if (disposed) return;
      // A hash typed or pasted by the user wins over a pending debounced write.
      if (timer) { clearTimeout(timer); timer = 0; }
      pending = false;
      apply();
    };
    window.addEventListener("hashchange", onHashChange, signal ? { signal } : undefined);
  }

  function dispose() {
    disposed = true;
    if (timer) { clearTimeout(timer); timer = 0; }
    pending = false;
    liveApply = null;
    if (onHashChange) window.removeEventListener("hashchange", onHashChange);
    if (activeHashState === api) activeHashState = null;
  }

  const api = {
    encode, decode, flush, schedule, watch, shareURL, copyLink, bindCopy, listen, dispose, snapshot,
    captureHash, applyLive, pauseWrites, restoreSnapshot,
    pausedClock: pausedClock, setClock: opts.clock ? setClock : null,
    fields, defaults, getState: opts.getState, onChange: null, exact: null,
    isLiveApply: () => liveApplying,
    writesPaused: () => writesPaused,
  };
  activeHashState = api;
  return api;
}

export function getActiveHashState() {
  return activeHashState;
}

// Remove a leftover fractal hash from the address bar (used by the index route).
export function clearHash() {
  if (!location.hash) return;
  try { history.replaceState(history.state, "", location.pathname + location.search); } catch (_) {}
}
