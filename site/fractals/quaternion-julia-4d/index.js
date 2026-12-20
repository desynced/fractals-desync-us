/* Viewer module interface for 4D Quaternion Julia Sculpture.
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountQuaternion, DEFAULTS, VIEW_PRESETS } from "./quaternion.js?v=16";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "view presets", "zoom", "reset view",
  "4d seed phase", "4d w-slice", "spatial twist", "glass / glow",
  "hyperplane XW", "hyperplane YW", "hyperplane ZW", "beer-lambert absorb",
  "play / pause", "speed",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountQuaternion(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
