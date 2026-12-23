/* Viewer module interface for Genus-2 Richelot / Humbert Slice (13).
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountHumbert, DEFAULTS, VIEW_PRESETS } from "./humbert.js?v=53";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "view presets", "prime p", "Humbert membrane opacity",
  "lazy walk", "walk speed", "chord glow", "zoom", "reset view",
  "inject at Jacobian", "inject at H_1 split", "step", "play / pause",
  "show Humbert wall", "highlight splitting edges",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountHumbert(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
