/* Viewer module interface for SLH-DSA / SPHINCS+ Hypertree (15).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountHypertree, DEFAULTS, VIEW_PRESETS } from "./hypertree.js?v=77";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "view presets", "tree depth d", "FORS reuse", "avalanche contrast", "branch spread",
  "zoom", "reset view", "play / pause", "orbit speed",
  "palette presets", "quality", "save png", "copy link", "reset all",
];

export function mount(host, opts) { return mountHypertree(host, opts); }
export function unmount(instance) { if (instance && instance.unmount) instance.unmount(); }
