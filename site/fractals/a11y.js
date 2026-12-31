/* Shared accessibility, paper-mode, WebGL recovery, and offline helpers.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const SW_URL = "/sw.js?v=74";
export const ASSET_V = SW_URL.split("?v=")[1];

// A cached page can survive a deployment. Never attribute that page's
// results to a newer set of assets just because the metadata endpoint changed.
export function metaForLoadedAssets(meta) {
  if (meta && meta.assetVersion === "v" + ASSET_V) return meta;
  if (meta && typeof console !== "undefined") {
    console.warn("Build metadata does not match this page. Reload before citing a commit.");
  }
  return null;
}

let cbPaletteOn = false;
let paperModeOn = false;
let announceTimer = 0;
let lastAnnounce = "";
let lastStatusToken = "";
let statusWatch = 0;
let cbHookInstalled = false;

export function prefersReducedMotion() {
  try {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (_) {
    return false;
  }
}

export function isCbPaletteOn() {
  return cbPaletteOn;
}

export function isPaperModeOn() {
  return paperModeOn;
}

export function announce(msg) {
  const text = String(msg || "").trim();
  if (!text) return;
  const el = document.getElementById("a11yStatus");
  if (!el) return;
  if (text === lastAnnounce) {
    el.textContent = "";
  }
  lastAnnounce = text;
  clearTimeout(announceTimer);
  el.textContent = text;
}

function ensureAnnouncer() {
  let el = document.getElementById("a11yStatus");
  if (el) return el;
  el = document.createElement("div");
  el.id = "a11yStatus";
  el.className = "a11y-status";
  el.setAttribute("aria-live", "polite");
  el.setAttribute("aria-atomic", "true");
  el.setAttribute("role", "status");
  document.body.appendChild(el);
  return el;
}

function statusTokenFromText(text) {
  const s = String(text || "");
  const keys = ["LOCKED", "STALLED", "ACCEPT", "REJECT"];
  for (let i = 0; i < keys.length; i++) {
    if (s.indexOf(keys[i]) >= 0) return keys[i];
  }
  return "";
}

export function watchStatusTelemetry(host) {
  stopStatusWatch();
  const tick = () => {
    const bar = (host || document).querySelector("#telemetryBar");
    const hud = (host || document).querySelector("#mathHud");
    const src = ((bar && bar.textContent) || "") + " " + ((hud && hud.textContent) || "");
    const token = statusTokenFromText(src);
    if (token && token !== lastStatusToken) {
      lastStatusToken = token;
      announce("Status " + token);
    }
    if (!token) lastStatusToken = "";
  };
  tick();
  statusWatch = setInterval(tick, 900);
}

export function stopStatusWatch() {
  if (statusWatch) {
    clearInterval(statusWatch);
    statusWatch = 0;
  }
}

// keepLinked: a shared link opened here keeps its speed and breath settings;
// playback is still paused.
export function applyReducedMotionDefaults(host, keepLinked) {
  if (!host || !prefersReducedMotion()) return false;
  const speed = host.querySelector('[data-range="speed"], #speed');
  if (speed && !keepLinked) {
    speed.value = speed.min != null && speed.min !== "" ? String(speed.min) : "0";
    speed.dispatchEvent(new Event("input", { bubbles: true }));
    speed.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const breath = host.querySelector("#breathToggle");
  if (breath && breath.checked && !keepLinked) {
    breath.checked = false;
    breath.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const play = host.querySelector("#playBtn");
  if (play) {
    const pressed = play.getAttribute("aria-pressed");
    const label = (play.textContent || "").toLowerCase();
    const playing = pressed === "true" || label.indexOf("pause") >= 0;
    if (playing) play.click();
  }
  const animBox = host.querySelector("#anim");
  if (!play && animBox && animBox.checked) animBox.click();
  host.dataset.reducedMotion = "1";
  announce("Reduced motion: auto animation paused");
  return true;
}

export function collapseMobileDrawer(host) {
  if (!host || window.innerWidth >= 768) return;
  const panel = host.querySelector("#panel");
  const btn = host.querySelector("#collapseBtn");
  if (!panel || !btn) return;
  if (!panel.classList.contains("collapsed")) btn.click();
}

export function installCbUniformHook() {
  if (cbHookInstalled) return;
  if (typeof WebGL2RenderingContext === "undefined") return;
  const proto = WebGL2RenderingContext.prototype;
  const orig = proto.useProgram;
  proto.useProgram = function (prog) {
    orig.call(this, prog);
    if (!prog) return;
    try {
      const loc = this.getUniformLocation(prog, "uCbPal");
      if (loc) this.uniform1f(loc, cbPaletteOn ? 1 : 0);
    } catch (_) {}
  };
  cbHookInstalled = true;
}

function currentInstance() {
  return window.fractalsApp && window.fractalsApp.current && window.fractalsApp.current.instance;
}

function rerender() {
  const inst = currentInstance();
  if (inst && typeof inst.render === "function") {
    try { inst.render(); } catch (_) {}
  }
}

export function setCbPalette(onFlag, host) {
  cbPaletteOn = !!onFlag;
  document.documentElement.classList.toggle("cb-palette", cbPaletteOn);
  document.body.classList.toggle("cb-palette", cbPaletteOn);
  if (host) host.classList.toggle("cb-palette", cbPaletteOn);
  const btn = (host || document).querySelector("#cbPalBtn");
  if (btn) {
    btn.setAttribute("aria-pressed", String(cbPaletteOn));
    btn.classList.toggle("active", cbPaletteOn);
    btn.textContent = cbPaletteOn ? "[ palette: CB on ]" : "[ palette: CB ]";
  }
  rerender();
  announce(cbPaletteOn ? "Colorblind-safe MATH DEBUG palette on" : "Default MATH DEBUG palette");
  return cbPaletteOn;
}

export function toggleCbPalette(host) {
  return setCbPalette(!cbPaletteOn, host);
}

export function setPaperMode(onFlag, host) {
  paperModeOn = !!onFlag;
  document.documentElement.classList.toggle("paper-mode", paperModeOn);
  document.body.classList.toggle("paper-mode", paperModeOn);
  if (host) host.classList.toggle("paper-mode", paperModeOn);
  const btn = (host || document).querySelector("#paperBtn");
  if (btn) {
    btn.setAttribute("aria-pressed", String(paperModeOn));
    btn.classList.toggle("active", paperModeOn);
  }
  announce(paperModeOn ? "Paper mode on" : "Paper mode off");
  return paperModeOn;
}

function paperizeImageData(img) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma < 26) {
      d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = 255;
    } else {
      const k = 0.28 + 0.22 * (1 - luma / 255);
      d[i] = Math.max(0, Math.min(255, Math.round(r * k)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round(g * k)));
      d[i + 2] = Math.max(0, Math.min(255, Math.round(b * k)));
      d[i + 3] = 255;
    }
  }
  return img;
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportPaperPNG(host) {
  const canvas = host && (host.querySelector("canvas.gl") || host.querySelector("canvas"));
  if (!canvas) throw new Error("no canvas");
  const mathBtn = host.querySelector('#modeViewSeg button[data-vismode="1"]');
  if (mathBtn) mathBtn.click();
  const inst = currentInstance();
  try { document.documentElement.dataset.fullRes = "1"; } catch (_) {}
  try {
    if (inst && typeof inst.render === "function") inst.render();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const srcW = Math.max(1, canvas.width);
    const srcH = Math.max(1, canvas.height);
    const grab = document.createElement("canvas");
    grab.width = srcW;
    grab.height = srcH;
    const gctx = grab.getContext("2d");
    gctx.drawImage(canvas, 0, 0);
    const img = gctx.getImageData(0, 0, srcW, srcH);
    paperizeImageData(img);
    gctx.putImageData(img, 0, 0);

    const out = document.createElement("canvas");
    out.width = srcW * 2;
    out.height = srcH * 2;
    const octx = out.getContext("2d");
    octx.imageSmoothingEnabled = false;
    octx.fillStyle = "#FFFFFF";
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(grab, 0, 0, out.width, out.height);

    const slug = (host.querySelector(".route-slug") && host.querySelector(".route-slug").textContent.trim()) || "fractal";
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const name = slug + "-paper-2x-" + stamp + ".png";
    await new Promise((resolve) => {
      if (out.toBlob) {
        out.toBlob((blob) => {
          if (blob) downloadBlob(blob, name);
          resolve();
        }, "image/png");
      } else {
        const a = document.createElement("a");
        a.download = name;
        a.href = out.toDataURL("image/png");
        a.click();
        resolve();
      }
    });
    announce("Saved print PNG 2x");
    return { width: out.width, height: out.height, name };
  } finally {
    try { delete document.documentElement.dataset.fullRes; } catch (_) {}
    if (inst && typeof inst.render === "function") inst.render();
  }
}

function showGlNotice(host, text) {
  if (!host) return;
  let note = host.querySelector("#glStatusNote");
  if (!note) {
    note = document.createElement("div");
    note.id = "glStatusNote";
    note.className = "gl-status-note";
    note.setAttribute("role", "status");
    host.appendChild(note);
  }
  note.hidden = !text;
  note.textContent = text || "";
}

export function bindWebGLContextRecovery(host, canvas, signal) {
  if (!canvas) return;
  const onLost = (event) => {
    event.preventDefault();
    host.dataset.glLost = "1";
    showGlNotice(host, "WebGL context lost. Waiting to restore.");
    announce("WebGL context lost");
  };
  const onRestored = () => {
    host.dataset.glLost = "0";
    showGlNotice(host, "WebGL context restored. Rebuilding view.");
    announce("WebGL context restored");
    const app = window.fractalsApp;
    if (app && typeof app.remount === "function") {
      Promise.resolve(app.remount()).catch(() => {}).finally(() => {
        showGlNotice(host, "");
      });
    } else {
      showGlNotice(host, "");
    }
  };
  canvas.addEventListener("webglcontextlost", onLost, signal ? { signal } : undefined);
  canvas.addEventListener("webglcontextrestored", onRestored, signal ? { signal } : undefined);
  canvas.dataset.glRecovery = "1";
}

export function registerServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.register(SW_URL, { scope: "/" }).catch(() => null);
}

function rectsOverlap(a, b, pad) {
  if (!a || !b) return false;
  const p = pad || 0;
  return !(a.right <= b.left + p || a.left >= b.right - p || a.bottom <= b.top + p || a.top >= b.bottom - p);
}

function visibleRect(el) {
  if (!el || el.hidden) return null;
  const st = window.getComputedStyle(el);
  if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return null;
  return r;
}

export function ensureViewerHud(host) {
  if (!host) return null;
  host.querySelectorAll(".math-hud").forEach((el) => el.classList.add("hud"));
  let hud = host.querySelector("#viewerHud");
  if (!hud) {
    const brand = host.querySelector(".brand span");
    const title = brand && brand.textContent ? brand.textContent.trim() : "fractals.desync.us";
    hud = document.createElement("div");
    hud.id = "viewerHud";
    hud.className = "hud";
    hud.innerHTML =
      '<div class="hud-title">' + title + "</div>" +
      '<div class="hud-sub">ART / MATH / DEBUG instrument</div>';
    host.appendChild(hud);
  }
  return hud;
}

export function layoutTopLeft(host) {
  if (!host) return;
  ensureViewerHud(host);
  const stageBox = host.getBoundingClientRect();
  const blockers = [];
  ["#projBtn", "#mathScopeBtn", "#guidedTour .tour-bar", "#guidedTour .tour-caption", "#guidedTour .tour-reopen", "#mathScopeDrawer"].forEach((sel) => {
    const el = host.querySelector(sel);
    const r = visibleRect(el);
    if (r) blockers.push(r);
  });
  let floor = stageBox.top + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--topbar-h")) || 44) + 10;
  for (let i = 0; i < blockers.length; i++) {
    if (blockers[i].bottom > floor) floor = blockers[i].bottom;
  }
  let topPx = Math.round(floor - stageBox.top + 8);
  host.style.setProperty("--hud-top", topPx + "px");
  const blocks = Array.from(host.querySelectorAll("#viewerHud, .math-hud"));
  for (let i = 0; i < blocks.length; i++) {
    const el = blocks[i];
    const nextTop = topPx + "px";
    if (el.style.top !== nextTop) el.style.top = nextTop;
    const r = visibleRect(el);
    if (r) topPx = Math.round(r.bottom - stageBox.top + 8);
  }
}

export function hudToolbarOverlap(host) {
  const root = host || document.querySelector(".stage") || document;
  const hud = Array.from(root.querySelectorAll(".hud")).find((el) => visibleRect(el));
  const hudRect = visibleRect(hud);
  const sels = ["#projBtn", "#mathScopeBtn", "#guidedTour .tour-bar", "#guidedTour .tour-caption"];
  const hits = [];
  if (!hudRect) return { hud: false, hits, overlap: false };
  for (let i = 0; i < sels.length; i++) {
    const el = root.querySelector(sels[i]);
    const r = visibleRect(el);
    if (r && rectsOverlap(hudRect, r, 0.5)) hits.push(sels[i]);
  }
  return { hud: true, hits, overlap: hits.length > 0, hudRect };
}

export function mountA11yChrome(host, opts) {
  if (!host) return null;
  const signal = opts && opts.signal;
  ensureAnnouncer();
  installCbUniformHook();
  const canvas = host.querySelector("canvas.gl") || host.querySelector("canvas");
  bindWebGLContextRecovery(host, canvas, signal);

  const modePanel = host.querySelector("#modeViewSeg");
  if (modePanel && !host.querySelector("#cbPalBtn")) {
    const wrap = document.createElement("div");
    wrap.className = "a11y-tools";
    wrap.innerHTML =
      '<button type="button" class="btn" id="cbPalBtn" aria-pressed="false">[ palette: CB ]</button>' +
      '<button type="button" class="btn" id="paperBtn" aria-pressed="false">[ paper ]</button>' +
      '<button type="button" class="btn" id="printPngBtn">[ print png ]</button>';
    const group = modePanel.closest("section.group") || modePanel.parentNode;
    group.appendChild(wrap);
  }

  const on = (target, type, fn) => {
    if (!target) return;
    target.addEventListener(type, fn, signal ? { signal } : undefined);
  };
  on(host.querySelector("#cbPalBtn"), "click", () => toggleCbPalette(host));
  on(host.querySelector("#paperBtn"), "click", () => {
    const mathBtn = host.querySelector('#modeViewSeg button[data-vismode="1"]');
    if (mathBtn) mathBtn.click();
    setPaperMode(!paperModeOn, host);
  });
  on(host.querySelector("#printPngBtn"), "click", () => {
    exportPaperPNG(host).catch(() => announce("Print PNG export failed"));
  });

  on(host, "click", (e) => {
    const modeBtn = e.target.closest("#modeViewSeg button");
    if (modeBtn) {
      const names = ["ART", "MATH", "DEBUG"];
      announce("View mode " + (names[Number(modeBtn.dataset.vismode)] || "ART"));
    }
    const preset = e.target.closest("[data-view], [data-preset], [data-cam], [data-p]");
    if (preset && preset.textContent) announce("Preset " + preset.textContent.trim());
  });

  const relayout = () => layoutTopLeft(host);
  const sharedLink = (location.hash || "").replace(/^#/, "").split("&").some((kv) => kv && !/^vm=/.test(kv));
  const afterPaint = () => {
    applyReducedMotionDefaults(host, sharedLink);
    collapseMobileDrawer(host);
    watchStatusTelemetry(host);
    relayout();
    const mode = host.querySelector("#modeViewSeg button[aria-pressed=true]");
    if (mode) announce("View mode " + mode.textContent.trim());
  };
  afterPaint();
  requestAnimationFrame(() => requestAnimationFrame(afterPaint));
  on(window, "resize", relayout);
  on(host, "click", () => { requestAnimationFrame(relayout); });
  const tour = host.querySelector("#guidedTour");
  if (tour && typeof MutationObserver !== "undefined") {
    const mo = new MutationObserver(relayout);
    mo.observe(tour, { attributes: true, childList: true, subtree: true, characterData: true });
    if (signal) signal.addEventListener("abort", () => mo.disconnect());
  }
  const hudObsRoot = host.querySelector("#mathHud");
  if (hudObsRoot && typeof MutationObserver !== "undefined") {
    const moHud = new MutationObserver(relayout);
    moHud.observe(hudObsRoot, { attributes: true, attributeFilter: ["hidden"], childList: true, characterData: true, subtree: true });
    if (signal) signal.addEventListener("abort", () => moHud.disconnect());
  }

  if (signal) {
    signal.addEventListener("abort", () => {
      stopStatusWatch();
      setCbPalette(false, host);
      setPaperMode(false, host);
    });
  }

  window.fractalsA11y = {
    announce,
    prefersReducedMotion,
    isCbPaletteOn,
    toggleCbPalette: () => toggleCbPalette(host),
    exportPaperPNG: () => exportPaperPNG(host),
    announcerText: () => (document.getElementById("a11yStatus") || {}).textContent || "",
    canvasHasRecovery: () => !!(canvas && canvas.dataset.glRecovery === "1"),
    layoutTopLeft: relayout,
    hudToolbarOverlap: () => hudToolbarOverlap(host),
  };
  return window.fractalsA11y;
}
