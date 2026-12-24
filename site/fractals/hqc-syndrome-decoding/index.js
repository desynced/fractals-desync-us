/* Viewer module interface for HQC / Quasi-Cyclic Syndrome Decoding (11).
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountSyndrome, DEFAULTS, VIEW_PRESETS } from "./syndrome.js?v=55";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "decode presets", "block length n", "error weight t", "decoder",
  "damping alpha", "step rate", "zoom", "reset view",
  "new error", "step", "play / pause", "flip bit",
  "tanner chords", "error ball",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountSyndrome(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
