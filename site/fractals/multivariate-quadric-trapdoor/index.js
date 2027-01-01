/* Viewer module interface for Multivariate Quadratic Trapdoor (14).
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountQuadric, DEFAULTS, VIEW_PRESETS } from "./quadric.js?v=80";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "view presets", "secret twist T", "vinegar slice v", "vinegar anchor",
  "toy Oil mix", "reveal Oil subspace", "third quadric",
  "glass / ceramic", "zoom", "reset view",
  "play / pause", "orbit speed",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountQuadric(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
