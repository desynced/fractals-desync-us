/* Viewer module interface for Delay-Differential Silk Attractor (08).
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountSilk, DEFAULTS, ATTRACTOR_PRESETS } from "./silk.js?v=33";

export const defaults = DEFAULTS;
export const presets = { views: ATTRACTOR_PRESETS };
export const controls = [
  "attractor presets", "zoom", "reset view",
  "delay tau", "nonlinearity / gain", "damping / feedback",
  "filament density", "splat size", "exposure",
  "play / pause", "speed",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountSilk(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
