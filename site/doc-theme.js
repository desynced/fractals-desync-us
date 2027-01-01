/* Zero-storage document and laboratory theme for fractals.desync.us.
 * Theme lives in memory and the optional ?theme= query only.
 * Supports terminal (black-and-green dark), slate, and paper (light),
 * with ?theme=dark -> terminal and ?theme=light -> paper aliases.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

const THEMES = ["slate", "paper", "terminal"];
const DOC_PATHS = {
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
  "/corrections": 1,
  "/corrections.html": 1,
  "/learn/pqc": 1,
  "/learn/pqc.html": 1,
  "/learn/investigate/entry-04": 1,
  "/learn/investigate/entry-04/": 1,
  "/learn/investigate/entry-04/index.html": 1,
};

function pageDefaultTheme() {
  try {
    const raw = (document.documentElement.getAttribute("data-default-theme") || "").toLowerCase();
    if (THEMES.indexOf(raw) >= 0) return raw;
  } catch (_) {}
  return "slate";
}

let currentTheme = pageDefaultTheme();

function normalizeTheme(raw) {
  const t = String(raw || "").toLowerCase();
  if (t === "dark") return "terminal";
  if (t === "light") return "paper";
  return THEMES.indexOf(t) >= 0 ? t : pageDefaultTheme();
}

export function readThemeFromUrl() {
  try {
    const q = new URLSearchParams(location.search).get("theme");
    return q ? normalizeTheme(q) : pageDefaultTheme();
  } catch (_) {
    return pageDefaultTheme();
  }
}

function writeThemeQuery(theme) {
  try {
    const url = new URL(location.href);
    url.searchParams.set("theme", theme);
    const next = url.pathname + url.search + url.hash;
    history.replaceState(null, "", next);
  } catch (_) {}
}

/* Low 1: shared ?theme= link builder. Preserves every existing query parameter
 * and the URL fragment, and only rewrites same-origin links to themed doc pages.
 * Returns the original href unchanged when the link is not a themed doc link.
 */
export function buildThemedHref(href, theme, baseOrigin) {
  const raw = String(href || "");
  if (!raw || raw.charAt(0) === "#" || /^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:/i.test(raw)) return raw;
  try {
    const origin = baseOrigin || (typeof location !== "undefined" ? location.origin : "https://fractals.desync.us");
    const url = new URL(raw, origin);
    if (url.origin !== origin) return raw;
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (!DOC_PATHS[path] && !DOC_PATHS[path + ".html"]) return raw;
    url.searchParams.set("theme", normalizeTheme(theme));
    // Keep relative hrefs relative; preserve path, query, and fragment.
    const isAbsolute = raw.charAt(0) === "/" || /^https?:/i.test(raw);
    const prefix = isAbsolute ? url.pathname : raw.split(/[?#]/)[0];
    return prefix + url.search + url.hash;
  } catch (_) {
    return raw;
  }
}

export function isThemeExplicitInUrl() {
  try {
    return new URLSearchParams(location.search).has("theme");
  } catch (_) {
    return false;
  }
}

/* Applies the active theme to a dynamically created link only when the theme is
 * explicit (?theme=... in the URL or chosen with the toggle), matching the
 * static-link behavior of preserveThemeOnLinks.
 */
export function applyThemeToDynamicLink(a) {
  if (!a || !themeLinkRewriteActive) return a;
  const href = a.getAttribute("href") || "";
  const next = buildThemedHref(href, currentTheme);
  if (next !== href) a.setAttribute("href", next);
  return a;
}

let themeLinkRewriteActive = false;
let themeChosen = false;

function preserveThemeOnLinks(theme) {
  // Zero-storage propagation: once a theme is explicit (?theme= in the URL or
  // chosen with the toggle), every internal hub link carries ?theme=<current>,
  // including terminal. The choice travels only in URLs, never in storage.
  themeLinkRewriteActive = isThemeExplicitInUrl() || themeChosen;
  if (!themeLinkRewriteActive) return;
  const links = document.querySelectorAll("a[href]");
  for (let i = 0; i < links.length; i++) {
    const a = links[i];
    const href = a.getAttribute("href") || "";
    if (!href) continue;
    const next = buildThemedHref(href, theme);
    if (next !== href) a.setAttribute("href", next);
  }
}

function paintToggle(theme) {
  const buttons = document.querySelectorAll("[data-theme-set]");
  for (let i = 0; i < buttons.length; i++) {
    const btn = buttons[i];
    const target = normalizeTheme(btn.getAttribute("data-theme-set"));
    const on = target === theme;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("active", on);
  }
}

export function applyTheme(theme, opts) {
  const next = normalizeTheme(theme);
  currentTheme = next;
  const root = document.documentElement;
  root.setAttribute("data-theme", next);
  root.style.colorScheme = next === "paper" ? "light" : "dark";
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.setAttribute("content", next === "paper" ? "light" : "dark");
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) {
    themeColor.setAttribute("content", next === "paper" ? "#f7f4ee" : (next === "terminal" ? "#050806" : "#1b2028"));
  }
  paintToggle(next);
  preserveThemeOnLinks(next);
  if (!opts || opts.writeQuery !== false) writeThemeQuery(next);
  return next;
}

export function mountDocTheme() {
  const initial = readThemeFromUrl();
  applyTheme(initial, { writeQuery: new URLSearchParams(location.search).has("theme") });
  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("[data-theme-set]") : null;
    if (!btn) return;
    themeChosen = true;
    applyTheme(btn.getAttribute("data-theme-set"));
  });
  return currentTheme;
}

export function currentDocTheme() {
  return currentTheme;
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountDocTheme);
  } else {
    mountDocTheme();
  }
}
