/* fractals.desync.us - directory index + SPA router with FLIP transitions. */
import { fractals, bySlug, TRACKS } from "./fractals/registry.js?v=79";
import { clearHash } from "./fractals/hash-state.js?v=79";
import { renderLineageMap, setLineageTrack, lineageNodes, lineageNodeFor, previewLineageNode } from "./fractals/lineage.js?v=79";
import { numericEditActive, applyEmbedMode } from "./fractals/viewer-chrome.js?v=79";
import { metaForLoadedAssets, registerServiceWorker } from "./fractals/a11y.js?v=79";
import { FINDINGS } from "./fractals/research/catalog-data.js";

import { buildBibtex, bibtexOptionsFromMeta } from "./fractals/citation-export.js?v=79";

async function currentCitation() {
  let meta = null;
  try {
    const response = await fetch("/build-meta.json", { cache: "no-store" });
    if (response.ok) meta = metaForLoadedAssets(await response.json());
  } catch (_) {}
  return buildBibtex(bibtexOptionsFromMeta(meta));
}

const $ = (id) => document.getElementById(id);
const indexEl = $("index"), stage = $("stage"), flip = $("flip"), flipImg = flip.querySelector("img");
const dirGroups = $("dirGroups");
const dirFilters = $("dirFilters");
const dirViews = $("dirViews");
const dirLineage = $("dirLineage");
const lineageScroll = $("lineageScroll");
const lineageLegend = $("lineageLegend");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const TRACK_IDS = TRACKS.map((t) => t.id);

let current = null;      // { entry, instance, module }
let busy = false;
let navGen = 0;
let navAbort = null;
let navPending = null;
let navDraining = false;
let lastOpenedSlug = null;
let activeTrack = "all";
let activeView = "grid";
let activeIndexTheme = "dark";
let lineageSvg = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), sleep(250)]);

/* ------------------------------------------------------------ Index ---- */
function trackFromURL() {
  const q = new URLSearchParams(location.search).get("track");
  return TRACK_IDS.indexOf(q) >= 0 ? q : "all";
}

function viewFromURL() {
  return new URLSearchParams(location.search).get("view") === "lineage" ? "lineage" : "grid";
}

function normalizeIndexTheme(mode) {
  const raw = String(mode || "").toLowerCase();
  if (raw === "light" || raw === "paper") return "paper";
  if (raw === "slate") return "slate";
  return "terminal";
}

function indexThemeFromURL() {
  const raw = (new URLSearchParams(location.search).get("theme") || "").toLowerCase();
  if (!raw) return "terminal";
  return normalizeIndexTheme(raw);
}

function applyIndexTheme(mode, { writeQuery = true } = {}) {
  const next = normalizeIndexTheme(mode);
  activeIndexTheme = next;
  const docTheme = next;
  document.documentElement.setAttribute("data-theme", docTheme);
  document.documentElement.style.colorScheme = next === "paper" ? "light" : "dark";
  const cs = document.querySelector('meta[name="color-scheme"]');
  if (cs) cs.setAttribute("content", next === "paper" ? "light" : "dark");
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc) tc.setAttribute("content", next === "paper" ? "#f7f4ee" : (next === "slate" ? "#1b2028" : "#050806"));
  document.querySelectorAll("[data-index-theme], [data-theme-set]").forEach((btn) => {
    const key = btn.getAttribute("data-theme-set") || btn.getAttribute("data-index-theme");
    const on = normalizeIndexTheme(key) === next;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("active", on);
  });
  preserveIndexThemeOnLinks(next);
  if (writeQuery) {
    try {
      const url = new URL(location.href);
      if (next === "paper") url.searchParams.set("theme", "paper");
      else if (next === "slate") url.searchParams.set("theme", "slate");
      else url.searchParams.delete("theme");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    } catch (_) {}
  }
  return next;
}

const INDEX_THEME_LINK_PATHS = {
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
  "/learn/investigate/entry-08": 1,
  "/learn/investigate/entry-08/": 1,
  "/learn/investigate/entry-04": 1,
  "/learn/investigate/entry-04/": 1,
  "/learn/investigate/entry-04/index.html": 1,
};

let indexThemeExplicit = false;

function preserveIndexThemeOnLinks(mode) {
  const links = document.querySelectorAll("a[href]");
  for (let i = 0; i < links.length; i++) {
    const a = links[i];
    const href = a.getAttribute("href") || "";
    if (!href || href.charAt(0) === "#" || href.indexOf("://") >= 0) continue;
    try {
      const url = new URL(href, location.origin);
      if (url.origin !== location.origin) continue;
      const path = url.pathname.replace(/\/+$/, "") || "/";
      if (!INDEX_THEME_LINK_PATHS[path] && !INDEX_THEME_LINK_PATHS[path + ".html"]) continue;
      if (indexThemeExplicit) url.searchParams.set("theme", mode);
      else url.searchParams.delete("theme");
      a.setAttribute("href", url.pathname + url.search + url.hash);
    } catch (_) {}
  }
}

function bindIndexTheme() {
  try { indexThemeExplicit = new URLSearchParams(location.search).has("theme"); } catch (_) {}
  applyIndexTheme(indexThemeFromURL(), { writeQuery: false });
  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("[data-index-theme], [data-theme-set]") : null;
    if (!btn) return;
    indexThemeExplicit = true;
    applyIndexTheme(btn.getAttribute("data-theme-set") || btn.getAttribute("data-index-theme"), { writeQuery: true });
  });
}

function renderFindingsStrip() {
  const grid = $("labFindingsGrid");
  if (!grid || !Array.isArray(FINDINGS)) return;
  grid.replaceChildren();
  for (let i = 0; i < FINDINGS.length; i++) {
    const f = FINDINGS[i];
    const card = document.createElement("a");
    card.className = "lab-finding-card";
    card.href = "/findings#" + f.id;
    const top = document.createElement("span");
    top.className = "lab-finding-top";
    const idSpan = document.createElement("strong");
    idSpan.textContent = f.id;
    const badge = document.createElement("span");
    badge.className = "lab-finding-badge lab-finding-badge-" + f.outcome;
    badge.textContent = f.outcome.toUpperCase();
    top.appendChild(idSpan);
    top.appendChild(badge);
    const title = document.createElement("span");
    title.className = "lab-finding-title";
    title.textContent = f.title;
    const cta = document.createElement("span");
    cta.className = "lab-finding-cta";
    cta.textContent = "Entry " + f.entryNumber + " | Reproduce & verify ->";
    card.appendChild(top);
    card.appendChild(title);
    card.appendChild(cta);
    grid.appendChild(card);
  }
}

function indexURL(track, view) {
  const params = new URLSearchParams();
  const t = track == null ? activeTrack : track;
  const v = view == null ? activeView : view;
  if (t && t !== "all") params.set("track", t);
  if (v === "lineage") params.set("view", "lineage");
  if (activeIndexTheme !== "terminal") params.set("theme", activeIndexTheme);
  const level = new URLSearchParams(location.search).get("level");
  if (["intuitive", "practitioner", "research"].includes(level)) params.set("level", level);
  const q = params.toString();
  return q ? "/?" + q : "/";
}

function writeIndexURL(push) {
  const next = indexURL(activeTrack, activeView);
  const cur = location.pathname + location.search;
  if (cur === next || (next === "/" && (cur === "/" || cur === "/index.html"))) return;
  try {
    if (push) history.pushState(history.state, "", next);
    else history.replaceState(history.state, "", next);
  } catch (_) {}
}

function indexQueryNeedsClean() {
  const params = new URLSearchParams(location.search);
  const rawTrack = params.get("track");
  const rawView = params.get("view");
  if (rawTrack != null && TRACK_IDS.indexOf(rawTrack) < 0) return true;
  if (rawView != null && rawView !== "lineage") return true;
  return false;
}

function normalizeIndexURL() {
  if (!indexQueryNeedsClean()) return;
  const next = indexURL(activeTrack, activeView);
  try { history.replaceState(history.state, "", next); } catch (_) {}
}

function scrollLineageIntoView() {
  if (!dirLineage || dirLineage.hidden) return;
  const behavior = reduceMotion.matches ? "auto" : "smooth";
  const run = () => {
    try { dirLineage.scrollIntoView({ behavior, block: "nearest" }); } catch (_) {
      try { dirLineage.scrollIntoView(true); } catch (__) {}
    }
    const scroller = dirLineage.closest(".terminal-content");
    if (!scroller) return;
    const box = dirLineage.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    if (box.top > view.top + 12 || box.bottom < view.top + 48) {
      const nextTop = scroller.scrollTop + (box.top - view.top) - 8;
      try { scroller.scrollTo({ top: Math.max(0, nextTop), behavior }); } catch (_) {
        scroller.scrollTop = Math.max(0, nextTop);
      }
    }
  };
  requestAnimationFrame(() => requestAnimationFrame(run));
}

function countFor(trackId) {
  return fractals.filter((f) => f.track === trackId).length;
}

function pillLabel(trackId) {
  if (trackId === "all") return "All (" + fractals.length + ")";
  const track = TRACKS.find((t) => t.id === trackId);
  return (track ? track.label : trackId) + " (" + countFor(trackId) + ")";
}

function syncPills() {
  if (!dirFilters) return;
  dirFilters.querySelectorAll(".dir-pill").forEach((btn) => {
    const on = btn.dataset.track === activeTrack;
    btn.setAttribute("aria-selected", on ? "true" : "false");
    btn.tabIndex = on ? 0 : -1;
  });
}

function syncViews() {
  if (!dirViews) return;
  dirViews.querySelectorAll(".dir-view").forEach((btn) => {
    const on = btn.dataset.view === activeView;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

function makeCard(f, i) {
  const li = document.createElement("li");
  li.className = "dir-item";
  li.style.setProperty("--i", String(i));
  const a = document.createElement("a");
  a.className = "card";
  a.href = "/" + f.slug;
  a.dataset.slug = f.slug;
  a.dataset.link = "";
  a.setAttribute("aria-label", `${f.index} ${f.title}, open interactive fractal`);

  const media = document.createElement("span");
  media.className = "card-media";
  const pic = document.createElement("picture");
  const img = document.createElement("img");
  img.loading = "lazy";
  img.src = f.thumbnailFallback || f.thumbnail;
  if (f.thumbnail && f.thumbnail.endsWith(".webp")) {
    const src = document.createElement("source");
    src.type = "image/webp"; src.srcset = f.thumbnail;
    pic.appendChild(src);
  }
  img.alt = `${f.title} preview`;
  img.width = 1440; img.height = 900;
  img.decoding = "async";
  img.draggable = false;
  pic.appendChild(img);
  media.appendChild(pic);
  const open = document.createElement("span");
  open.className = "card-open";
  open.setAttribute("aria-hidden", "true");
  open.textContent = "[ open ]";
  media.appendChild(open);

  const body = document.createElement("span");
  body.className = "card-body";
  body.innerHTML =
    `<span class="card-kicker"><span class="card-index">${f.index}</span><span class="card-family">${f.family}</span></span>` +
    `<span class="card-title">${f.title}</span>` +
    `<span class="card-sub">${f.subtitle}</span>` +
    `<span class="card-summary">${f.summary}</span>` +
    `<span class="card-meta"><span>${f.author}</span><span>${f.year}</span><span>${f.tags.join(" / ")}</span></span>`;
  a.appendChild(media);
  a.appendChild(body);
  li.appendChild(a);
  return li;
}

function ensureLineage() {
  if (!lineageScroll) return;
  if (!lineageSvg || !lineageScroll.contains(lineageSvg)) {
    lineageSvg = renderLineageMap(lineageScroll, lineageLegend);
  }
  setLineageTrack(lineageSvg, activeTrack);
}

function applyViewChrome() {
  const lineage = activeView === "lineage";
  if (dirGroups) dirGroups.hidden = lineage;
  if (dirLineage) dirLineage.hidden = !lineage;
  if (lineage) ensureLineage();
  syncViews();
}

function renderIndex() {
  if (!dirGroups) return;
  dirGroups.innerHTML = "";
  let delay = 0;
  TRACKS.forEach((track) => {
    if (activeTrack !== "all" && activeTrack !== track.id) return;
    const items = fractals.filter((f) => f.track === track.id);
    if (!items.length) return;
    const section = document.createElement("section");
    section.className = "dir-group";
    section.dataset.track = track.id;
    const headId = "trackHead-" + track.id;
    section.setAttribute("aria-labelledby", headId);
    const h = document.createElement("h2");
    h.className = "dir-group-title";
    h.id = headId;
    h.innerHTML = `${track.label} <span class="dir-group-count">(${items.length})</span>`;
    const ol = document.createElement("ol");
    ol.className = "dir-list";
    ol.setAttribute("role", "list");
    items.forEach((f) => { ol.appendChild(makeCard(f, delay++)); });
    section.appendChild(h);
    section.appendChild(ol);
    dirGroups.appendChild(section);
  });
  const n = String(fractals.length).padStart(2, "0");
  $("dirMeta").textContent = `${n} indexed`;
  $("topbarCount").textContent = `${n} indexed`;
  syncPills();
  applyViewChrome();
}

function setTrack(track, { syncURL = true, push = false } = {}) {
  const next = track === "all" || TRACK_IDS.indexOf(track) >= 0 ? track : "all";
  if (next === activeTrack && dirGroups && dirGroups.childElementCount) {
    syncPills();
    setLineageTrack(lineageSvg, next);
    if (syncURL) writeIndexURL(push);
    return;
  }
  activeTrack = next;
  renderIndex();
  if (syncURL) writeIndexURL(push);
}

function setView(view, { syncURL = true, push = false, scroll = false } = {}) {
  const next = view === "lineage" ? "lineage" : "grid";
  activeView = next;
  applyViewChrome();
  if (syncURL) writeIndexURL(push);
  if (scroll && next === "lineage") scrollLineageIntoView();
}

function jumpToGallery(push) {
  if (!dirGroups) return;
  if (activeView !== "grid") setView("grid", { push });
  const first = dirGroups.querySelector(".card");
  if (first) first.focus({ preventScroll: true });
  dirGroups.scrollIntoView({ block: "start", behavior: "instant" });
}

function ensureSlugVisible(slug) {
  if (!slug) return;
  const entry = bySlug(slug);
  if (!entry) return;
  if (activeView === "lineage") return;
  if (activeTrack !== "all" && entry.track !== activeTrack) setTrack("all", { syncURL: true });
}

const cards = () => Array.from(dirGroups ? dirGroups.querySelectorAll(".card") : []);
function cardFor(slug) { return dirGroups ? dirGroups.querySelector(`.card[data-slug="${CSS.escape(slug)}"]`) : null; }

function indexItems() {
  return activeView === "lineage" ? lineageNodes(dirLineage) : cards();
}
function indexItemFor(slug) {
  return activeView === "lineage" ? lineageNodeFor(slug, dirLineage) : cardFor(slug);
}

function focusCard(i) {
  const c = indexItems();
  if (!c.length) return;
  const k = (i + c.length) % c.length;
  c[k].focus({ preventScroll: false });
}

function bindFilters() {
  if (!dirFilters) return;
  dirFilters.querySelectorAll(".dir-pill").forEach((btn) => {
    btn.textContent = pillLabel(btn.dataset.track);
  });
  dirFilters.addEventListener("click", (e) => {
    const btn = e.target.closest(".dir-pill");
    if (!btn || busy) return;
    setTrack(btn.dataset.track, { syncURL: true, push: true });
    btn.focus({ preventScroll: true });
  });
  dirFilters.addEventListener("keydown", (e) => {
    const pills = Array.from(dirFilters.querySelectorAll(".dir-pill"));
    const i = pills.indexOf(document.activeElement);
    if (i < 0) return;
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % pills.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + pills.length) % pills.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = pills.length - 1;
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    setTrack(pills[next].dataset.track, { syncURL: true, push: true });
    pills[next].focus({ preventScroll: true });
  });
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (_) {}
  ta.remove();
  return ok;
}

async function copyBibtex(btn) {
  const citation = await currentCitation();
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext !== false) {
      await navigator.clipboard.writeText(citation);
      ok = true;
    }
  } catch (_) { ok = false; }
  if (!ok) ok = fallbackCopy(citation);
  if (btn) {
    btn.textContent = ok ? "Copied BibTeX" : "[ cite failed ]";
    clearTimeout(btn._citeTimer);
    btn._citeTimer = setTimeout(() => { btn.textContent = "[ cite ]"; }, 1500);
  }
}

function bindCite() {
  const btn = document.getElementById("citeBtn");
  if (!btn) return;
  btn.addEventListener("click", () => { copyBibtex(btn); });
}

function bindViews() {
  if (!dirViews) return;
  dirViews.addEventListener("click", (e) => {
    const btn = e.target.closest(".dir-view");
    if (!btn || busy) return;
    setView(btn.dataset.view, { syncURL: true, push: true, scroll: true });
    btn.focus({ preventScroll: true });
  });
  dirViews.addEventListener("keydown", (e) => {
    const btns = Array.from(dirViews.querySelectorAll(".dir-view"));
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % btns.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + btns.length) % btns.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = btns.length - 1;
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    setView(btns[next].dataset.view, { syncURL: true, push: true, scroll: true });
    btns[next].focus({ preventScroll: true });
  });
}

/* ---------------------------------------------------------- Routing ---- */
function routeFromPath(pathname) {
  const p = decodeURIComponent(pathname).replace(/^\/+|\/+$/g, "");
  if (!p || p === "index.html") return { kind: "index" };
  const entry = bySlug(p);
  return entry ? { kind: "fractal", entry } : { kind: "missing", slug: p };
}

function setRouteLabel(entry) {
  const sep = $("routeSep"), here = $("routeHere");
  if (sep && here) {
    if (entry) { sep.hidden = false; here.textContent = entry.slug; }
    else { sep.hidden = true; here.textContent = ""; }
  }
  document.title = entry ? `${entry.title} / fractals.desync.us` : "fractals.desync.us";
}

/* ------------------------------------------------------- Transition ---- */
function rectOf(el) {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}
function placeFlip(r) {
  flip.style.left = r.left + "px";
  flip.style.top = r.top + "px";
  flip.style.width = r.width + "px";
  flip.style.height = r.height + "px";
}
function coverTransform(from, to) {
  // transform that maps the `to` box onto the `from` box (uniform scale, centered) - used as the FLIP inverse
  const s = Math.max(from.width / to.width, from.height / to.height);
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${s})`;
}

async function animate(el, frames, opts, signal) {
  if (signal && signal.aborted) return null;
  const a = el.animate(frames, opts);
  const onAbort = () => { try { a.cancel(); } catch (_) {} };
  if (signal) signal.addEventListener("abort", onAbort, { once: true });
  // Never let a stalled animation clock hold the router: fall back to a timer.
  const dur = (opts && opts.duration) || 0;
  const guard = sleep(dur + 400).then(() => { try { a.finish(); } catch (_) {} });
  try { await Promise.race([a.finished, guard]); } catch (_) {}
  if (signal) signal.removeEventListener("abort", onAbort);
  return a;
}

function abortableSleep(ms, signal) {
  if (!signal) return sleep(ms);
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const id = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(id);
      resolve();
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function snapshotURL(instance) {
  try {
    if (instance && instance.canvas && instance.canvas.width > 1) return instance.canvas.toDataURL("image/png");
  } catch (_) {}
  return null;
}

function syncEntrySwitch() {
  const sel = document.getElementById("entrySwitch");
  if (sel && current && current.entry && sel.value !== current.entry.slug) {
    sel.value = current.entry.slug;
  }
}


/* v2.4.0: the index hub console (opener, goal cards, level toggle, status pills,
 * Next Step trail) is injected only while the directory is shown, and only on
 * the directory routes, so every viewer shell keeps the same <body> as /. */
let indexConsoleStarted = false;
function ensureIndexConsole() {
  if (indexConsoleStarted) return;
  const path = location.pathname.replace(/\/+$/, "") || "/";
  if (path !== "/" && path !== "/index.html") return;
  if (document.body.classList.contains("in-viewer")) return;
  indexConsoleStarted = true;
  Promise.all([import("./doc-level.js?v=79"), import("./hub-console.js?v=79")])
    .then(([lvl, hub]) => {
      hub.mountHubConsole("/");
      lvl.applyLevel(lvl.readLevelFromUrl(), { writeQuery: lvl.isLevelExplicitInUrl() });
    })
    .catch(() => { indexConsoleStarted = false; });
}

/* --------------------------------------------------------- Mounting ---- */
async function mountFractal(entry, gen, signal) {
  const module = await entry.load();
  if ((gen != null && gen !== navGen) || (signal && signal.aborted)) {
    return null;
  }
  if (current) unmountFractal();
  stage.hidden = false;
  stage.dataset.slug = entry.slug;
  const instance = module.mount(stage, { onBack: () => goIndex(true), signal: signal || null });
  if ((gen != null && gen !== navGen) || (signal && signal.aborted)) {
    try { module.unmount ? module.unmount(instance) : instance.unmount(); } catch (_) {}
    stage.hidden = true;
    stage.replaceChildren();
    document.body.classList.remove("in-viewer");
    return null;
  }
  current = { entry, instance, module, gen: gen || navGen };
  document.body.classList.add("in-viewer");
  setRouteLabel(entry);
  syncEntrySwitch();
  return instance;
}

async function remountCurrent() {
  if (!current) return null;
  const entry = current.entry;
  unmountFractal();
  return mountFractal(entry, navGen, navAbort ? navAbort.signal : null);
}

function unmountFractal() {
  if (!current) return;
  const prevCanvas = current.instance && current.instance.canvas;
  try { current.module.unmount ? current.module.unmount(current.instance) : current.instance.unmount(); } catch (_) {}
  if (prevCanvas) {
    try { prevCanvas.width = 0; prevCanvas.height = 0; } catch (_) {}
  }
  current = null;
  delete stage.dataset.glLost;
  stage.hidden = true;
  stage.replaceChildren();
  document.body.classList.remove("in-viewer");
}

function showIndex(focusSlug) {
  indexEl.hidden = false;
  indexEl.classList.remove("is-leaving", "is-returning");
  setRouteLabel(null);
  const target = focusSlug && (indexItemFor(focusSlug) || indexItems()[0]);
  if (target && matchMedia("(hover: hover)").matches) target.focus({ preventScroll: true });
}

/* ------------------------------------------------------------ Open ----- */
async function openFractal(entry, { animateIt = true, sourceCard = null, gen = navGen, signal = null } = {}) {
  lastOpenedSlug = entry.slug;
  const card = sourceCard || cardFor(entry.slug);
  const media = card && !indexEl.hidden ? card.querySelector(".card-media") : null;
  const from = media ? rectOf(media) : null;
  const doAnim = animateIt && from && !reduceMotion.matches;

  try {
    if (doAnim) {
      const img = media.querySelector("img");
      flipImg.src = (img && (img.currentSrc || img.src)) || entry.thumbnailFallback;
      placeFlip(from);
      flip.hidden = false;
      flip.style.opacity = "1";
      flip.style.borderColor = "rgba(0,255,0,1)";
      media.style.visibility = "hidden";
      indexEl.classList.add("is-leaving");
    }
    const instance = await mountFractal(entry, gen, signal);
    if (!instance || gen !== navGen || (signal && signal.aborted)) return;
    if (!doAnim) {
      indexEl.hidden = true;
      if (animateIt && !reduceMotion.matches) {
        stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-in-out" });
      }
      return;
    }
    stage.style.opacity = "0";
    await nextFrame();
    if (gen !== navGen || (signal && signal.aborted)) return;
    const dest = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const grow = animate(flip, [
      { left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px" },
      { left: "0px", top: "0px", width: dest.width + "px", height: dest.height + "px" },
    ], { duration: 720, easing: EASE, fill: "forwards" }, signal);
    await Promise.all([grow, abortableSleep(380, signal)]);
    if (gen !== navGen || (signal && signal.aborted)) return;
    instance.render && instance.render();
    stage.style.opacity = "";
    const reveal = animate(stage, [{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: "ease-in-out", fill: "forwards" }, signal);
    const fade = animate(flip, [{ opacity: 1 }, { opacity: 0 }], { duration: 360, easing: "ease-in-out", fill: "forwards" }, signal);
    await Promise.all([reveal, fade]);
    stage.getAnimations().forEach((a) => a.cancel());
    flip.getAnimations().forEach((a) => a.cancel());
  } finally {
    flip.getAnimations().forEach((a) => a.cancel());
    flip.hidden = true;
    flipImg.removeAttribute("src");
    stage.style.opacity = "";
    if (current) indexEl.hidden = true;
    indexEl.classList.remove("is-leaving");
    if (media) media.style.visibility = "";
  }
}

/* ------------------------------------------------------------ Back ----- */
async function closeToIndex({ animateIt = true, gen = navGen, signal = null } = {}) {
  if (!current) {
    showIndex(lastOpenedSlug);
    return;
  }
  const slug = current.entry.slug;
  try {
    ensureSlugVisible(slug);
    indexEl.hidden = false;
    indexEl.classList.add("is-returning");
    const card = cardFor(slug);
    const media = card ? card.querySelector(".card-media") : null;
    const doAnim = animateIt && media && !reduceMotion.matches;
    if (!doAnim) {
      unmountFractal();
      indexEl.classList.remove("is-returning");
      showIndex(slug);
      return;
    }
    const snap = snapshotURL(current.instance);
    const to = rectOf(media);
    const from = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    flipImg.src = snap || current.entry.thumbnailFallback;
    placeFlip(from);
    flip.hidden = false;
    flip.style.opacity = "0";
    await animate(flip, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-in-out", fill: "forwards" }, signal);
    if (gen !== navGen || (signal && signal.aborted)) {
      unmountFractal();
      return;
    }
    flip.style.opacity = "1";
    flip.getAnimations().forEach((a) => a.cancel());
    unmountFractal();
    media.style.visibility = "hidden";
    const shrink = animate(flip, [
      { left: "0px", top: "0px", width: from.width + "px", height: from.height + "px" },
      { left: to.left + "px", top: to.top + "px", width: to.width + "px", height: to.height + "px" },
    ], { duration: 680, easing: EASE, fill: "forwards" }, signal);
    indexEl.classList.remove("is-returning");
    indexEl.classList.add("is-shown");
    await shrink;
    media.style.visibility = "";
    if (gen !== navGen || (signal && signal.aborted)) return;
    await animate(flip, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-in-out", fill: "forwards" }, signal);
  } finally {
    flip.getAnimations().forEach((a) => a.cancel());
    flip.hidden = true;
    flipImg.removeAttribute("src");
    indexEl.classList.remove("is-returning", "is-shown");
    const card = cardFor(slug);
    if (card && card.querySelector(".card-media")) card.querySelector(".card-media").style.visibility = "";
    if (gen === navGen && (!signal || !signal.aborted)) {
      if (current) unmountFractal();
      showIndex(slug);
    }
  }
}

/* ------------------------------------------- Unified Navigation Queue -- */
// Single scheduler for dropdown, popstate, directory links, [ ] hotkeys, and direct URLs.
// Latest requested route always wins; stale in-flight mounts abort cleanly via navGen + AbortController.
function scheduleRoute(opts = {}) {
  navGen += 1;
  if (navAbort) {
    try { navAbort.abort(); } catch (_) {}
  }
  navAbort = new AbortController();
  navPending = {
    gen: navGen,
    signal: navAbort.signal,
    animateIt: opts.animateIt !== false,
    sourceCard: opts.sourceCard || null,
  };
  if (!navDraining) {
    return drainNavigation();
  }
  return Promise.resolve();
}

async function drainNavigation() {
  if (navDraining) return;
  navDraining = true;
  busy = true;
  try {
    while (navPending) {
      const req = navPending;
      navPending = null;
      await applyRouteNow(req);
    }
  } finally {
    navDraining = false;
    busy = false;
    syncEntrySwitch();
  }
}

async function applyRouteNow(req) {
  const { gen, signal, animateIt, sourceCard } = req;
  if (gen !== navGen || signal.aborted) return;
  const r = routeFromPath(location.pathname);
  if (r.kind === "fractal") {
    if (current && current.entry.slug === r.entry.slug) {
      syncEntrySwitch();
      return;
    }
    if (current) unmountFractal();
    await openFractal(r.entry, {
      animateIt: animateIt && !indexEl.hidden,
      sourceCard,
      gen,
      signal,
    });
  } else {
    if (r.kind === "missing" && location.pathname !== "/") {
      history.replaceState(history.state, "", indexURL(activeTrack, activeView));
    }
    const urlTrack = trackFromURL();
    const urlView = viewFromURL();
    if (urlTrack !== activeTrack) setTrack(urlTrack, { syncURL: false });
    if (urlView !== activeView) setView(urlView, { syncURL: false, scroll: urlView === "lineage" });
    normalizeIndexURL();
    if (current) await closeToIndex({ animateIt, gen, signal });
    else showIndex(lastOpenedSlug);
    ensureIndexConsole();
    if (gen === navGen && !signal.aborted) {
      if (location.hash === "#dirGroups") jumpToGallery(false);
      clearHash();
    }
  }
}

function applyRoute(animateIt) {
  return scheduleRoute({ animateIt: !!animateIt });
}

function navigate(url, push = true) {
  if (push) history.pushState({ spa: true }, "", url);
  return scheduleRoute({ animateIt: true });
}

function goIndex(fromUI) {
  if (history.state && history.state.spa && history.state.from === "index") {
    history.back();
  } else {
    history.pushState({ spa: true }, "", indexURL(activeTrack, activeView));
    scheduleRoute({ animateIt: true });
  }
}

document.addEventListener("click", (e) => {
  const gallery = e.target.closest('a[href="#dirGroups"]');
  if (gallery && !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    jumpToGallery(true);
    return;
  }
  const a = e.target.closest("a[data-link]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const href = a.getAttribute("href") || "";
  const url = new URL(href, location.href);
  if (a.classList.contains("card") || a.classList.contains("lineage-node") || a.classList.contains("lineage-open")) {
    if (a.classList.contains("lineage-node") && !previewLineageNode(a)) return;
    history.pushState({ spa: true, from: "index" }, "", url.pathname);
    scheduleRoute({ animateIt: true, sourceCard: a.classList.contains("card") ? a : null });
  } else if (url.pathname === "/") {
    if (current) goIndex(true);
  }
});

window.addEventListener("popstate", () => {
  scheduleRoute({ animateIt: true });
});

window.addEventListener("pagehide", () => {
  unmountFractal();
});

function executeJump(slug) {
  if (!slug) { syncEntrySwitch(); return false; }
  const entry = bySlug(slug);
  if (!entry) { syncEntrySwitch(); return false; }
  if (current && current.entry && current.entry.slug === entry.slug && !navDraining) {
    syncEntrySwitch();
    return false;
  }
  try { history.pushState({ spa: true }, "", "/" + entry.slug); } catch (_) {}
  clearHash();
  scheduleRoute({ animateIt: false });
  return true;
}

window.addEventListener("fractals-jump", (e) => {
  const slug = e && e.detail && e.detail.slug;
  executeJump(slug);
});

/* --------------------------------------------------------- Keyboard ---- */
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (current) {
    if (e.key === "Escape") {
      if (numericEditActive()) return;
      e.preventDefault();
      goIndex(true);
    }
    return;
  }
  if (indexEl.hidden || busy) return;
  if (document.activeElement && (
    document.activeElement.classList.contains("dir-pill") ||
    document.activeElement.classList.contains("dir-view")
  )) return;
  const c = indexItems();
  const i = c.indexOf(document.activeElement);
  const k = e.key;
  if (k === "ArrowDown" || k === "ArrowRight" || k === "j") { e.preventDefault(); focusCard(i < 0 ? 0 : i + 1); }
  else if (k === "ArrowUp" || k === "ArrowLeft" || k === "k") { e.preventDefault(); focusCard(i < 0 ? c.length - 1 : i - 1); }
  else if (k === "Home") { e.preventDefault(); focusCard(0); }
  else if (k === "End") { e.preventDefault(); focusCard(c.length - 1); }
  else if (k === "Enter" && i < 0 && document.activeElement === document.body) { e.preventDefault(); c[0] && c[0].dispatchEvent(new MouseEvent("click", { bubbles: true })); }
});

/* ------------------------------------------------------------- Boot ---- */
applyEmbedMode();
registerServiceWorker();
activeTrack = trackFromURL();
activeView = viewFromURL();
renderFindingsStrip();
bindIndexTheme();
bindFilters();
bindViews();
bindCite();
renderIndex();
history.replaceState(Object.assign({}, history.state || {}, { spa: false }), "", location.href);
normalizeIndexURL();
applyRoute(false);
if (activeView === "lineage") scrollLineageIntoView();
requestAnimationFrame(() => document.body.classList.add("ready"));

// Debug / test hook
window.fractalsApp = {
  get current() { return current; },
  get busy() { return busy; },
  get navGen() { return navGen; },
  navigate: (url, push = true) => navigate(url, push),
  get track() { return activeTrack; },
  get view() { return activeView; },
  registry: fractals,
  tracks: TRACKS,
  setTrack: (id) => setTrack(id, { syncURL: true }),
  setView: (id) => setView(id, { syncURL: true, push: true, scroll: true }),
  remount: () => remountCurrent(),
};
