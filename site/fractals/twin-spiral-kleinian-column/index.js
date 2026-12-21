/* Viewer module interface for Twin-Spiral Kleinian Column.
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 */
import { mount as mountKleinian, DEFAULTS, VIEW_PRESETS } from "./kleinian.js?v=22";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "view presets", "zoom", "reset view",
  "animate", "animation speed", "breath / phase amplitude",
  "julia cJ real", "julia cJ imag", "max iterations", "mirror symmetry",
  "hyperbolic stipple", "stipple strength", "supersampling", "gamma / polish",
  "palette stops", "palette presets", "palette cycling", "cycle speed", "manual phase shift",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountKleinian(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
