/* Viewer module interface for Falcon / FN-DSA Lattice Trapdoor (16).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountFalcon, DEFAULTS, VIEW_PRESETS } from "./falcon.js?v=72";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "view presets", "basis skew", "Gaussian sigma", "FFO reveal", "lattice rings",
  "zoom", "reset view", "play / pause", "orbit speed",
  "palette presets", "quality", "save png", "copy link", "reset all",
];

export function mount(host, opts) { return mountFalcon(host, opts); }
export function unmount(instance) { if (instance && instance.unmount) instance.unmount(); }
