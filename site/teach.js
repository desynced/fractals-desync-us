/* Educator portal for fractals.desync.us. Plain ASCII. */
import { registerServiceWorker, announce } from "/fractals/a11y.js?v=33";

registerServiceWorker();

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

async function copyText(text) {
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext !== false) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch (_) { ok = false; }
  if (!ok) ok = fallbackCopy(text);
  return ok;
}

document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-copy]");
  if (!btn) return;
  const id = btn.getAttribute("data-copy");
  const src = document.getElementById(id);
  if (!src) return;
  const ok = await copyText(src.textContent || "");
  const idle = btn.getAttribute("data-idle") || btn.textContent;
  btn.setAttribute("data-idle", idle);
  btn.textContent = ok ? "[ copied ]" : "[ copy failed ]";
  announce(ok ? "Copied snippet" : "Copy failed");
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.textContent = idle; }, 1500);
});
