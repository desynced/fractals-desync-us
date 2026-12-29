/* Viewer module interface for Tropical Polytope and p-adic Tree (18).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountTropical, DEFAULTS, VIEW_PRESETS } from "./tropical.js?v=71";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "view presets", "prime p (2 / 3 / 5)", "tropical bend", "tree depth", "tree / polytope blend",
  "zoom", "reset view", "play / pause", "orbit speed",
  "palette presets", "quality", "save png", "copy link", "reset all",
];

export function mount(host, opts) { return mountTropical(host, opts); }
export function unmount(instance) { if (instance && instance.unmount) instance.unmount(); }
