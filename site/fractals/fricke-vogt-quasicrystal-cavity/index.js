/* Viewer module interface for Fricke-Vogt / KKT Quasicrystal Cavity (10).
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountCavity, DEFAULTS, VIEW_PRESETS } from "./cavity.js?v=66";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "cavity presets", "zoom", "reset view",
  "invariant C", "trace depth", "clip radius", "map phase",
  "iridescence / glass", "cayley cones",
  "play / pause", "orbit speed", "v breath",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountCavity(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
