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
  "/learn/pqc": 1,
  "/learn/pqc.html": 1,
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

function preserveThemeOnLinks(theme) {
  const links = document.querySelectorAll("a[href]");
  for (let i = 0; i < links.length; i++) {
    const a = links[i];
    const href = a.getAttribute("href") || "";
    if (!href || href.charAt(0) === "#" || href.indexOf("://") >= 0) continue;
    try {
      const url = new URL(href, location.origin);
      const path = url.pathname.replace(/\/+$/, "") || "/";
      if (!DOC_PATHS[path] && !DOC_PATHS[path + ".html"]) continue;
      url.searchParams.set("theme", theme);
      a.setAttribute("href", url.pathname + url.search + url.hash);
    } catch (_) {}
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
