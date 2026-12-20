/* Viewer module interface for Apollonian Crystal Tunnel (05).
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountApollonian, DEFAULTS, VIEW_PRESETS } from "./apollonian.js?v=14";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "flight mode", "view presets", "zoom", "reset view",
  "inversion scale", "tunnel twist", "dispersion", "bloom", "aperture", "focus distance",
  "play / pause", "progressive refinement", "speed",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountApollonian(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
