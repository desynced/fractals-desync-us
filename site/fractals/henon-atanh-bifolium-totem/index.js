/* Viewer module interface for Henon-Atanh Bifolium Totem.
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 */
import { mount as mountHenon, DEFAULTS, VIEW_PRESETS } from "./henon.js?v=61";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "view presets", "zoom", "reset view",
  "morph / seed", "henon warp", "atanh gain", "bifolium trap", "symmetry (none / mirror / quad)",
  "lyapunov stretch", "atanh branch cuts",
  "play / pause", "speed",
  "palette presets", "palette shift", "supersampling",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountHenon(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
