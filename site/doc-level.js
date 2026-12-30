/* v2.2.0 zero-storage knowledge-level toggle for /learn/pqc.
 * v2.4.0: loaded on every hub and drives advanced-drawer density.
 * Level lives in memory and the optional ?level= query only
 * (intuitive | practitioner | research; default practitioner on /learn/pqc).
 * Sets data-level on <html>; visibility of [data-for-level] copy is pure CSS.
 * Propagates ?level= on internal hub links alongside ?theme= without
 * clobbering other query parameters or the fragment.
 * Mirrors site/doc-theme.js. Zero storage: URL query only.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

export const LEVELS = ["intuitive", "practitioner", "research"];
const DEFAULT_LEVEL = "practitioner";
const HUB_PATHS = {
  "/": 1,
  "/index.html": 1,
  "/findings": 1,
  "/findings.html": 1,
  "/research": 1,
  "/research.html": 1,
  "/teach": 1,
  "/teach.html": 1,
  "/labs": 1,
  "/labs.html": 1,
  "/verify": 1,
  "/verify.html": 1,
  "/benchmarks": 1,
  "/benchmarks.html": 1,
  "/learn/pqc": 1,
  "/learn/pqc.html": 1,
  "/learn/investigate/entry-04": 1,
  "/learn/investigate/entry-04/": 1,
  "/learn/investigate/entry-04/index.html": 1,
};

let currentLevel = DEFAULT_LEVEL;
let levelChosen = false;
let levelLinkRewriteActive = false;

export function normalizeLevel(raw) {
  const t = String(raw || "").toLowerCase();
  return LEVELS.indexOf(t) >= 0 ? t : DEFAULT_LEVEL;
}

export function readLevelFromUrl() {
  try {
    const q = new URLSearchParams(location.search).get("level");
    return q ? normalizeLevel(q) : DEFAULT_LEVEL;
  } catch (_) {
    return DEFAULT_LEVEL;
  }
}

export function isLevelExplicitInUrl() {
  try {
    const q = new URLSearchParams(location.search).get("level");
    return q !== null && LEVELS.indexOf(String(q).toLowerCase()) >= 0;
  } catch (_) {
    return false;
  }
}

function writeLevelQuery(level) {
  try {
    const url = new URL(location.href);
    url.searchParams.set("level", level);
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  } catch (_) {}
}

/* Adds ?level=<current> to same-origin hub links, keeping every other query
 * parameter (including ?theme=) and the fragment. */
export function buildLeveledHref(href, level, baseOrigin) {
  const raw = String(href || "");
  if (!raw || raw.charAt(0) === "#") return raw;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:/i.test(raw)) return raw;
  try {
    const origin = baseOrigin || (typeof location !== "undefined" ? location.origin : "https://fractals.desync.us");
    const url = new URL(raw, origin);
    if (url.origin !== origin) return raw;
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (!HUB_PATHS[path] && !HUB_PATHS[path + ".html"]) return raw;
    url.searchParams.set("level", normalizeLevel(level));
    const isAbsolute = raw.charAt(0) === "/" || /^https?:/i.test(raw);
    const prefix = isAbsolute ? url.pathname : raw.split(/[?#]/)[0];
    return prefix + url.search + url.hash;
  } catch (_) {
    return raw;
  }
}

function preserveLevelOnLinks(level) {
  levelLinkRewriteActive = isLevelExplicitInUrl() || levelChosen;
  if (!levelLinkRewriteActive) return;
  const links = document.querySelectorAll("a[href]");
  for (let i = 0; i < links.length; i++) {
    const a = links[i];
    const href = a.getAttribute("href") || "";
    if (!href) continue;
    const next = buildLeveledHref(href, level);
    if (next !== href) a.setAttribute("href", next);
  }
}

/* Links created later by page scripts (curriculum stages, recipe links). */
function watchDynamicLinks() {
  if (typeof MutationObserver !== "function") return;
  const mo = new MutationObserver((records) => {
    if (!levelLinkRewriteActive) return;
    for (const rec of records) {
      for (const node of rec.addedNodes) {
        if (!node || node.nodeType !== 1) continue;
        const list = [];
        if (node.matches && node.matches("a[href]")) list.push(node);
        if (node.querySelectorAll) for (const a of node.querySelectorAll("a[href]")) list.push(a);
        for (const a of list) {
          const href = a.getAttribute("href") || "";
          const next = buildLeveledHref(href, currentLevel);
          if (next !== href) a.setAttribute("href", next);
        }
      }
    }
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
}

function paintToggle(level) {
  const buttons = document.querySelectorAll("[data-level-set]");
  for (let i = 0; i < buttons.length; i++) {
    const btn = buttons[i];
    const on = normalizeLevel(btn.getAttribute("data-level-set")) === level &&
      btn.getAttribute("data-level-set") === level;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("active", on);
  }
}

/* v2.4.0 surface density: native <details class="advanced-drawer"> drawers are
 * opened or closed through el.open only (never duplicated controls).
 *   data-drawer="practitioner": open unless level is intuitive.
 *   data-drawer="research": open only when level is research.
 * Booth Mode (/learn/pqc#demo, body.pqc-booth) takes precedence: every drawer is
 * opened and CSS hides the drawer summaries and hub console chrome, so the
 * Booth layout matches the pre-v2.4.0 compact demo. Users can still toggle any
 * drawer by hand until the next level change. Zero storage. */
export function isBoothMode() {
  if (typeof document === "undefined" || !document.body) return false;
  if (document.body.classList.contains("pqc-booth")) return true;
  try {
    return /^#demo(?:-lab[1-5])?$/.test(location.hash || "") && !!document.getElementById("demo");
  } catch (_) {
    return false;
  }
}

export function syncAdvancedDrawers(level) {
  if (typeof document === "undefined") return;
  const next = normalizeLevel(level || currentLevel);
  const booth = isBoothMode();
  if (document.body) document.body.classList.toggle("hub-booth", booth);
  const drawers = document.querySelectorAll("details.advanced-drawer");
  for (let i = 0; i < drawers.length; i++) {
    const d = drawers[i];
    const kind = d.getAttribute("data-drawer") || "practitioner";
    const open = booth ? true : (kind === "research" ? next === "research" : next !== "intuitive");
    if (d.open !== open) d.open = open;
  }
}

export function applyLevel(level, opts) {
  const next = normalizeLevel(level);
  currentLevel = next;
  document.documentElement.setAttribute("data-level", next);
  paintToggle(next);
  preserveLevelOnLinks(next);
  syncAdvancedDrawers(next);
  if (!opts || opts.writeQuery !== false) writeLevelQuery(next);
  return next;
}

export function currentDocLevel() {
  return currentLevel;
}

export function mountDocLevel() {
  const initial = readLevelFromUrl();
  applyLevel(initial, { writeQuery: isLevelExplicitInUrl() });
  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("[data-level-set]") : null;
    if (!btn) return;
    levelChosen = true;
    applyLevel(btn.getAttribute("data-level-set"));
  });
  watchDynamicLinks();
  window.addEventListener("hashchange", () => syncAdvancedDrawers(currentLevel));
  if (typeof MutationObserver === "function" && document.body) {
    let lastBooth = isBoothMode();
    new MutationObserver(() => {
      const b = isBoothMode();
      if (b !== lastBooth) {
        lastBooth = b;
        syncAdvancedDrawers(currentLevel);
      }
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  return currentLevel;
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountDocLevel);
  } else {
    mountDocLevel();
  }
}
