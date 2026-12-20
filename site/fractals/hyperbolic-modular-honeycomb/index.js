/* Viewer module interface for Hyperbolic H3 Modular Honeycomb (07).
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountHoneycomb, DEFAULTS, VIEW_PRESETS } from "./honeycomb.js?v=13";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "arithmetic group", "camera presets", "zoom", "reset view",
  "geodesic arch thickness", "ford / horosphere cusp", "twist / warp",
  "hyperbolic metric scale", "arch / cusp glow", "lighting / material",
  "play / pause", "speed",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountHoneycomb(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
