/* Viewer module interface for FHE Noise-Budget Cliff (17).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import { mount as mountFhe, DEFAULTS, VIEW_PRESETS } from "./fhe.js?v=80";

export const defaults = DEFAULTS;
export const presets = { views: VIEW_PRESETS };
export const controls = [
  "view presets", "mult depth L", "base noise e0", "bootstrap refresh", "modulus shell",
  "zoom", "reset view", "play / pause", "orbit speed",
  "palette presets", "quality", "save png", "copy link", "reset all",
];

export function mount(host, opts) { return mountFhe(host, opts); }
export function unmount(instance) { if (instance && instance.unmount) instance.unmount(); }
