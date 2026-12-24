/* Shared guided tours for fractals.desync.us viewers.
 * Tour steps live in tours-data.js. The morph, Presenter Mode, clicker, and
 * checkpoint engine lives in tour-engine.js and is mounted from viewer chrome.
 * Hidden with the HUD (H). Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */

import { TOURS, tourFor, stepsFor } from "./tours-data.js?v=55";
import { createTourEngine, getTourEngine } from "./tour-engine.js?v=55";

export { TOURS, tourFor, stepsFor };

function currentSlug() {
  const path = (location.pathname || "").replace(/\/+$/, "");
  const leaf = path.split("/").pop() || "";
  return leaf.replace(/\.html$/i, "");
}

export function mountGuidedTour(host, opts) {
  const existing = getTourEngine();
  if (existing && host && host.querySelector("#guidedTour")) return existing;
  const slug = (opts && opts.slug) || currentSlug();
  const steps = stepsFor(slug);
  if (!host || !steps.length) return null;
  return createTourEngine(host, opts);
}
