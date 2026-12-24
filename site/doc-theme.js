/* Zero-storage document theme for /teach, /labs, and /verify.
 * Theme lives in memory and the optional ?theme= query only.
 * Theme state stays in memory and the optional query string.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

const THEMES = ["slate", "paper", "terminal"];
const DEFAULT_THEME = "slate";
const DOC_PATHS = { "/teach": 1, "/labs": 1, "/verify": 1, "/teach.html": 1, "/labs.html": 1, "/verify.html": 1, "/research": 1, "/research.html": 1 };

let currentTheme = DEFAULT_THEME;

function normalizeTheme(raw) {
  const t = String(raw || "").toLowerCase();
  return THEMES.indexOf(t) >= 0 ? t : DEFAULT_THEME;
}

export function readThemeFromUrl() {
  try {
    return normalizeTheme(new URLSearchParams(location.search).get("theme"));
  } catch (_) {
    return DEFAULT_THEME;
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
    const on = btn.getAttribute("data-theme-set") === theme;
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
    themeColor.setAttribute("content", next === "paper" ? "#f7f4ee" : (next === "terminal" ? "#000000" : "#1b2028"));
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
    const btn = e.target.closest("[data-theme-set]");
    if (!btn) return;
    applyTheme(btn.getAttribute("data-theme-set"));
  });
  return currentTheme;
}

export function currentDocTheme() {
  return currentTheme;
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountDocTheme);
} else {
  mountDocTheme();
}
