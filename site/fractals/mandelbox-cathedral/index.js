/* Viewer module interface for 3D Mandelbox Cathedral.
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountMandelbox, DEFAULTS, VIEW_PRESETS } from "./mandelbox.js?v=21";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "view presets", "zoom", "reset view",
  "fold scale", "fold twist", "min radius", "volumetric glow", "material preset",
  "play / pause", "speed",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountMandelbox(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
