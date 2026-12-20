/* fractals.desync.us - directory index + SPA router with FLIP transitions. */
import { fractals, bySlug } from "./fractals/registry.js?v=14";
import { clearHash } from "./fractals/hash-state.js?v=14";

const $ = (id) => document.getElementById(id);
const indexEl = $("index"), stage = $("stage"), flip = $("flip"), flipImg = flip.querySelector("img");
const dirList = $("dirList");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

let current = null;      // { entry, instance, module }
let busy = false;
let lastOpenedSlug = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), sleep(250)]);

/* ------------------------------------------------------------ Index ---- */
function renderIndex() {
  dirList.innerHTML = "";
  fractals.forEach((f, i) => {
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
    dirList.appendChild(li);
  });
  const n = String(fractals.length).padStart(2, "0");
  $("dirMeta").textContent = `${n} indexed`;
  $("topbarCount").textContent = `${n} indexed`;
}

const cards = () => Array.from(dirList.querySelectorAll(".card"));
function cardFor(slug) { return dirList.querySelector(`.card[data-slug="${CSS.escape(slug)}"]`); }

function focusCard(i) {
  const c = cards();
  if (!c.length) return;
  const k = (i + c.length) % c.length;
  c[k].focus({ preventScroll: false });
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
  if (entry) { sep.hidden = false; here.textContent = entry.slug; }
  else { sep.hidden = true; here.textContent = ""; }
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

async function animate(el, frames, opts) {
  const a = el.animate(frames, opts);
  // Never let a stalled animation clock hold the router: fall back to a timer.
  const dur = (opts && opts.duration) || 0;
  const guard = sleep(dur + 400).then(() => { try { a.finish(); } catch (_) {} });
  try { await Promise.race([a.finished, guard]); } catch (_) {}
  return a;
}

function snapshotURL(instance) {
  try {
    if (instance && instance.canvas && instance.canvas.width > 1) return instance.canvas.toDataURL("image/png");
  } catch (_) {}
  return null;
}

/* --------------------------------------------------------- Mounting ---- */
async function mountFractal(entry) {
  const module = await entry.load();
  stage.hidden = false;
  stage.dataset.slug = entry.slug;
  const instance = module.mount(stage, { onBack: () => goIndex(true) });
  current = { entry, instance, module };
  document.body.classList.add("in-viewer");
  setRouteLabel(entry);
  return instance;
}
function unmountFractal() {
  if (!current) return;
  try { current.module.unmount ? current.module.unmount(current.instance) : current.instance.unmount(); } catch (_) {}
  current = null;
  stage.hidden = true;
  stage.replaceChildren();
  document.body.classList.remove("in-viewer");
}

function showIndex(focusSlug) {
  indexEl.hidden = false;
  indexEl.classList.remove("is-leaving", "is-returning");
  setRouteLabel(null);
  const target = (focusSlug && cardFor(focusSlug)) || cards()[0];
  if (target && matchMedia("(hover: hover)").matches) target.focus({ preventScroll: true });
}

/* ------------------------------------------------------------ Open ----- */
async function openFractal(entry, { animateIt = true, sourceCard = null } = {}) {
  if (busy || current) return;
  busy = true;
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
    const instance = await mountFractal(entry);
    if (!doAnim) {
      indexEl.hidden = true;
      if (animateIt && !reduceMotion.matches) {
        stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-in-out" });
      }
      return;
    }
    stage.style.opacity = "0";
    await nextFrame();
    const to = rectOf(flip); // flip currently at `from`; destination is the viewport
    const dest = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const grow = animate(flip, [
      { left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px" },
      { left: "0px", top: "0px", width: dest.width + "px", height: dest.height + "px" },
    ], { duration: 720, easing: EASE, fill: "forwards" });
    await Promise.all([grow, sleep(380)]);
    // crossfade from the static preview to the live render underneath
    instance.render && instance.render();
    stage.style.opacity = "";
    const reveal = animate(stage, [{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: "ease-in-out", fill: "forwards" });
    const fade = animate(flip, [{ opacity: 1 }, { opacity: 0 }], { duration: 360, easing: "ease-in-out", fill: "forwards" });
    await Promise.all([reveal, fade]);
    stage.getAnimations().forEach((a) => a.cancel());
    flip.getAnimations().forEach((a) => a.cancel());
  } finally {
    flip.hidden = true;
    flipImg.removeAttribute("src");
    stage.style.opacity = "";
    indexEl.hidden = true;
    indexEl.classList.remove("is-leaving");
    if (media) media.style.visibility = "";
    busy = false;
  }
}

/* ------------------------------------------------------------ Back ----- */
async function closeToIndex({ animateIt = true } = {}) {
  if (busy || !current) return;
  busy = true;
  const slug = current.entry.slug;
  try {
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
    // fade chrome + live canvas into the snapshot overlay
    await animate(flip, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-in-out", fill: "forwards" }).then(() => {});
    flip.style.opacity = "1";
    flip.getAnimations().forEach((a) => a.cancel());
    unmountFractal();
    media.style.visibility = "hidden";
    const shrink = animate(flip, [
      { left: "0px", top: "0px", width: from.width + "px", height: from.height + "px" },
      { left: to.left + "px", top: to.top + "px", width: to.width + "px", height: to.height + "px" },
    ], { duration: 680, easing: EASE, fill: "forwards" });
    indexEl.classList.remove("is-returning");
    indexEl.classList.add("is-shown");
    await shrink;
    media.style.visibility = "";
    await animate(flip, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-in-out", fill: "forwards" });
  } finally {
    flip.getAnimations().forEach((a) => a.cancel());
    flip.hidden = true;
    flipImg.removeAttribute("src");
    if (current) unmountFractal();
    indexEl.classList.remove("is-returning", "is-shown");
    const card = cardFor(slug);
    if (card) card.querySelector(".card-media").style.visibility = "";
    showIndex(slug);
    busy = false;
  }
}

/* ------------------------------------------------------- Navigation ---- */
function navigate(url, push = true) {
  if (push) history.pushState({ spa: true }, "", url);
  return applyRoute(true);
}

async function applyRoute(animateIt) {
  const r = routeFromPath(location.pathname);
  if (r.kind === "fractal") {
    if (current && current.entry.slug === r.entry.slug) return;
    if (current) unmountFractal();
    await openFractal(r.entry, { animateIt: animateIt && !indexEl.hidden });
  } else {
    if (r.kind === "missing" && location.pathname !== "/") {
      history.replaceState(history.state, "", "/");
    }
    if (current) await closeToIndex({ animateIt });
    else showIndex(lastOpenedSlug);
    // The directory never carries fractal settings in its URL.
    clearHash();
  }
}

function goIndex(fromUI) {
  if (busy) return;
  if (history.state && history.state.spa && history.state.from === "index") {
    history.back();
  } else {
    history.pushState({ spa: true }, "", "/");
    applyRoute(true);
  }
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-link]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (busy) return;
  const url = new URL(a.href, location.href);
  if (a.classList.contains("card")) {
    history.pushState({ spa: true, from: "index" }, "", url.pathname);
    applyRoute(true);
  } else if (url.pathname === "/") {
    if (current) goIndex(true);
  }
});

window.addEventListener("popstate", () => { applyRoute(true); });

/* --------------------------------------------------------- Keyboard ---- */
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (current) {
    if (e.key === "Escape") { e.preventDefault(); goIndex(true); }
    return;
  }
  if (indexEl.hidden || busy) return;
  const c = cards();
  const i = c.indexOf(document.activeElement);
  const k = e.key;
  if (k === "ArrowDown" || k === "ArrowRight" || k === "j") { e.preventDefault(); focusCard(i < 0 ? 0 : i + 1); }
  else if (k === "ArrowUp" || k === "ArrowLeft" || k === "k") { e.preventDefault(); focusCard(i < 0 ? c.length - 1 : i - 1); }
  else if (k === "Home") { e.preventDefault(); focusCard(0); }
  else if (k === "End") { e.preventDefault(); focusCard(c.length - 1); }
  else if (k === "Enter" && i < 0 && document.activeElement === document.body) { e.preventDefault(); c[0] && c[0].click(); }
});

/* ------------------------------------------------------------- Boot ---- */
renderIndex();
history.replaceState(Object.assign({}, history.state || {}, { spa: false }), "", location.href);
applyRoute(false);
requestAnimationFrame(() => document.body.classList.add("ready"));

// Debug / test hook
window.fractalsApp = {
  get current() { return current; },
  get busy() { return busy; },
  registry: fractals,
};
