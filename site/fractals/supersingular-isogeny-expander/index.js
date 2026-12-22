/* Viewer module interface for Supersingular Isogeny Expander (09).
 * Every fractal module exports: mount(host, opts) -> { unmount() }, plus presets / defaults / controls.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountExpander, DEFAULTS, CAMERA_PRESETS } from "./expander.js?v=42";

export const defaults = DEFAULTS;
export const presets = { views: CAMERA_PRESETS };
export const controls = [
  "prime presets", "camera presets", "zoom", "reset view",
  "step rate", "lazy walk", "arc curvature", "glow / pulse",
  "F_p-rational spine", "auto-impulse loop",
  "drop impulse", "step +1", "play / pause",
  "palette presets", "quality",
  "save png", "copy link", "reset all",
];

export function mount(host, opts) {
  return mountExpander(host, opts);
}
export function unmount(instance) {
  if (instance && instance.unmount) instance.unmount();
}
