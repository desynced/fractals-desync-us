/* Viewer module interface for ZK-STARK / FRI Polynomial Folding (12).
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountFolding, DEFAULTS, VIEW_PRESETS } from "./folding.js?v=65";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "folding presets", "domain size N", "blowup B", "challenge alpha",
  "fraud amplitude", "fold focus", "zoom", "reset view",
  "inject single-leaf corruption", "clear fraud", "new polynomial", "new queries",
  "play / pause", "butterfly arcs", "query beams",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountFolding(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
