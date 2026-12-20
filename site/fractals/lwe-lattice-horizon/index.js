/* Viewer module interface for LWE Lattice Horizon (06).
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountLwe, DEFAULTS, PRESETS } from "./lwe.js?v=12";

export const defaults = DEFAULTS;
export const presets = { views: PRESETS };
export const controls = [
  "flight mode", "view mode", "presets", "zoom", "reset view",
  "lwe error", "basis skew", "modulus q fold", "bloom & dof",
  "babai vs shortest error", "spectral reciprocal",
  "play / pause", "progressive refinement", "speed",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountLwe(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
