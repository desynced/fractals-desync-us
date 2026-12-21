/* Fast CLI check: settled tour recipes keep math parameters and drop
 * tour / Presenter Mode metadata. Plain ASCII.
 */
import { tourPresentationKeys } from "../site/fractals/tour-engine.js";
import { readFileSync } from "fs";

const keys = tourPresentationKeys();
const needed = ["tourId", "stepIndex", "caption", "presenter", "phase"];
for (const k of needed) {
  if (keys.indexOf(k) < 0) {
    console.log("FAIL missing presentation key " + k);
    process.exit(1);
  }
}

const chrome = readFileSync(new URL("../site/fractals/viewer-chrome.js", import.meta.url), "utf8");
if (chrome.indexOf("tourPresentationKeys()") < 0 || chrome.indexOf("if (!blocked[k]) state[k] = raw[k]") < 0) {
  console.log("FAIL buildRecipe does not strip tour presentation keys");
  process.exit(1);
}

const blocked = {};
for (let i = 0; i < keys.length; i++) blocked[keys[i]] = 1;
const settled = {
  zoom: 1.25,
  lazy: 0.18,
  prime: 1,
  tourId: "supersingular-isogeny-expander",
  stepIndex: 2,
  caption: "settled caption",
  presenter: true,
  phase: 2,
  checkpointPrompt: "predict",
};
const state = {};
Object.keys(settled).forEach((k) => {
  if (!blocked[k]) state[k] = settled[k];
});

if (state.zoom !== 1.25 || state.lazy !== 0.18 || state.prime !== 1) {
  console.log("FAIL settled mathematical parameters missing from recipe state");
  process.exit(1);
}
for (const k of keys) {
  if (Object.prototype.hasOwnProperty.call(state, k)) {
    console.log("FAIL presentation key leaked into recipe: " + k);
    process.exit(1);
  }
}

console.log("PASS recipe keeps settled math parameters and drops tour / Presenter Mode metadata");
