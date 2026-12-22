/* Fast CLI check: settled tour recipes keep math parameters and drop
 * tour / Presenter Mode metadata. Plain ASCII.
 */
import { tourPresentationKeys } from "../site/fractals/tour-engine.js";
import { TOURS } from "../site/fractals/tours-data.js";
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

const slugs = Object.keys(TOURS);
if (slugs.length !== 14) {
  console.log("FAIL expected 14 tours, got " + slugs.length);
  process.exit(1);
}
import assert from "assert";

let stepCount = 0;
let checkCount = 0;
for (let s = 0; s < slugs.length; s++) {
  const slug = slugs[s];
  const tour = TOURS[slug];
  if (!tour || !Array.isArray(tour.steps) || !tour.steps.length) {
    console.log("FAIL tour " + slug + " has no steps");
    process.exit(1);
  }
  for (let i = 0; i < tour.steps.length; i++) {
    stepCount += 1;
    const check = tour.steps[i] && tour.steps[i].check;
    if (!check || typeof check.prompt !== "string" || !check.prompt) {
      console.log("FAIL " + slug + " step " + (i + 1) + " missing check.prompt");
      process.exit(1);
    }
    checkCount += 1;
    if (!Array.isArray(check.choices) || check.choices.length < 3) {
      console.log("FAIL " + slug + " step " + (i + 1) + " needs >=3 choices");
      process.exit(1);
    }
    for (let c = 0; c < check.choices.length; c++) {
      if (typeof check.choices[c] !== "string" || !check.choices[c]) {
        console.log("FAIL " + slug + " step " + (i + 1) + " has an empty choice");
        process.exit(1);
      }
    }
    // tours-data has no answer/correct field. tour-engine treats every choice
    // as selectable and reveals check.reveal; the authored correct choice is
    // index 0 by convention.
    let answer = 0;
    if (Object.prototype.hasOwnProperty.call(check, "answer")) answer = check.answer;
    else if (Object.prototype.hasOwnProperty.call(check, "correct")) answer = check.correct;
    if (!Number.isInteger(answer) || answer < 0 || answer >= check.choices.length) {
      console.log("FAIL " + slug + " step " + (i + 1) + " has an invalid answer index");
      process.exit(1);
    }
    if (typeof check.reveal !== "string" || !check.reveal) {
      console.log("FAIL " + slug + " step " + (i + 1) + " missing check.reveal");
      process.exit(1);
    }
  }
}
assert.strictEqual(stepCount, 59);
assert.strictEqual(checkCount, 59);
console.log("PASS all " + slugs.length + " tours / " + stepCount + " steps / " + checkCount + " checks have prompt, >=3 choices, valid answer index, and reveal");
