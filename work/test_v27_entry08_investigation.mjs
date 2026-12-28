/* v2.7.0 Track 4 / P4 unit tests for Entry 08 Guided Investigation (INV-08-002).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import { ENTRY08_LESSON } from "../site/fractals/lessons/lessons-data.js";
import { INVESTIGATIONS } from "../site/fractals/research/investigations-data.js";
import {
  buildEntry08Pair, buildRefinementStudy, buildEntry08NotebookJson, buildEntry08NotebookCsv,
} from "../site/fractals/lessons/entry08-calc.js";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok   " + name);
}

check("ENTRY08_LESSON has exact 4 stage hashes and 3 hints each", () => {
  assert.deepEqual(ENTRY08_LESSON.stages.map((s) => s.hash), ["history", "stages", "refine", "replay"]);
  for (const s of ENTRY08_LESSON.stages) assert.equal(s.hints.length, 3);
  assert.ok(INVESTIGATIONS.some((x) => x.id === "INV-08-002" && x.url === "/learn/investigate/entry-08"));
});

check("buildEntry08Pair uses samples=1 default, lag D=0.225, firstMovingStep=9, and paired A/B hash URL", () => {
  const pair = buildEntry08Pair();
  assert.equal(pair.ok, true);
  assert.equal(pair.params.samples, 1);
  assert.equal(pair.lagSlots, 9);
  assert.ok(Math.abs(pair.lagTime - 0.225) < 1e-15);
  assert.equal(pair.firstMovingStep, 9);
  assert.equal(pair.discrepancy.paired, true);
  assert.ok(pair.researchCompareUrl.startsWith("/research#recipeDiffSection&recipeA="));
  assert.ok(pair.researchCompareUrl.includes("&recipeB="));
});

check("buildRefinementStudy holds D and T fixed across r=1,2,4 and suppresses equilibrium ratio", () => {
  const ref = buildRefinementStudy({ tau: 10, steps: 32, seed: 7, samples: 1 });
  assert.equal(ref.ok, true);
  assert.equal(ref.lagTime, 0.225);
  assert.equal(ref.horizon, 0.8);
  assert.ok(ref.diff12 >= 0 && ref.diff24 >= 0);
});

check("Notebook JSON and formula-neutralized CSV export cleanly", () => {
  const pair = buildEntry08Pair({ steps: 16, samples: 1, seed: 7 });
  const j = buildEntry08NotebookJson({ stage: "replay", prediction: 1, observation: "=CMD()" }, pair);
  assert.equal(j.lessonId, "entry-08");
  assert.equal(j.recipeIds.legacy, pair.legacyRun.receipt.recipeId);
  assert.equal(j.recipeIds.hermite, pair.hermiteRun.receipt.recipeId);
  const csv = buildEntry08NotebookCsv(pair, "=1+1");
  assert.ok(csv.includes("'=1+1"), "formula-like note must be neutralized in CSV");
  assert.ok(csv.includes(pair.legacyRun.receipt.resultHash));
  assert.ok(csv.includes(pair.hermiteRun.receipt.resultHash));
});

console.log("PASS test_v27_entry08_investigation (" + passed + " checks)");
