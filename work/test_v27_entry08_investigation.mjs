/* v2.7.1 Track 4 / P4 unit & regression tests for Entry 08 Guided Investigation (INV-08-002).
 * Covers P1-01 validation, P2-01 refinementStudy export, P2-02 short-horizon transition,
 * P3-02 sample 0 labeling, and P3-03 runnable CLI commands.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ENTRY08_LESSON } from "../site/fractals/lessons/lessons-data.js";
import { INVESTIGATIONS } from "../site/fractals/research/investigations-data.js";
import {
  validateEntry08Inputs, buildEntry08Pair, buildRefinementStudy,
  buildEntry08NotebookJson, buildEntry08NotebookCsv,
} from "../site/fractals/lessons/entry08-calc.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok   " + name);
}

check("ENTRY08_LESSON has exact 4 stage hashes and 3 hints each", () => {
  assert.deepEqual(ENTRY08_LESSON.stages.map((s) => s.hash), ["history", "stages", "refine", "replay"]);
  for (const s of ENTRY08_LESSON.stages) assert.equal(s.hints.length, 3);
  assert.ok(INVESTIGATIONS.some((x) => x.id === "INV-08-002" && x.url === "/learn/investigate/entry-08/"));
});

check("P1-01: validateEntry08Inputs accepts bounds including seed=0 and rejects invalid strings without defaults", () => {
  const okMin = validateEntry08Inputs({ tau: "2", steps: "8", seed: "0", samples: "1" });
  assert.equal(okMin.ok, true);
  assert.deepEqual(okMin.params, { beta: 2.0, gamma: 1.0, tau: 2, steps: 8, seed: 0, samples: 1 });

  const okMax = validateEntry08Inputs({ tau: "32", steps: "256", seed: "4294967295", samples: "64" });
  assert.equal(okMax.ok, true);
  assert.equal(okMax.params.seed, 4294967295);

  for (const bad of [
    { tau: "33", steps: "64", seed: "7", samples: "1" },
    { tau: "1", steps: "64", seed: "7", samples: "1" },
    { tau: "10.5", steps: "64", seed: "7", samples: "1" },
    { tau: "", steps: "64", seed: "7", samples: "1" },
    { tau: "10", steps: "7", seed: "7", samples: "1" },
    { tau: "10", steps: "257", seed: "7", samples: "1" },
    { tau: "10", steps: "64", seed: "-1", samples: "1" },
    { tau: "10", steps: "64", seed: "4294967296", samples: "1" },
    { tau: "10", steps: "64", seed: "1e2", samples: "1" },
    { tau: "10", steps: "64", seed: "7", samples: "0" },
    { tau: "10", steps: "64", seed: "7", samples: "65" },
  ]) {
    const res = validateEntry08Inputs(bad);
    assert.equal(res.ok, false, "expected invalid: " + JSON.stringify(bad));
    assert.equal(res.params, null);
    assert.ok(res.errors.length > 0);
  }
});

check("buildEntry08Pair uses samples=1 default, lag D=0.225, firstEligibleStep=9, and paired A/B hash URL", () => {
  const pair = buildEntry08Pair();
  assert.equal(pair.ok, true);
  assert.equal(pair.params.samples, 1);
  assert.equal(pair.lagSlots, 9);
  assert.ok(Math.abs(pair.lagTime - 0.225) < 1e-15);
  assert.equal(pair.firstMovingStep, 9);
  assert.equal(pair.firstEligibleStep, 9);
  assert.equal(pair.minStepsToObserveTransition, 10);
  assert.equal(pair.transitionObserved, true);
  assert.equal(pair.discrepancy.paired, true);
  assert.ok(pair.researchCompareUrl.startsWith("/research#recipeDiffSection&recipeA="));
  assert.ok(pair.researchCompareUrl.includes("&recipeB="));
});

check("P2-02: short-horizon transition distinguishes eligible vs observed for tau=32, steps=8,31,32,33", () => {
  for (const [steps, expected] of [[8, false], [31, false], [32, true], [33, true]]) {
    const pair = buildEntry08Pair({ tau: 32, steps, seed: 7, samples: 1 });
    assert.equal(pair.ok, true);
    assert.equal(pair.firstEligibleStep, 31);
    assert.equal(pair.minStepsToObserveTransition, 32);
    assert.equal(pair.transitionObserved, expected, "steps=" + steps);
    assert.equal(pair.hermiteTrace.trace.length, steps);
  }
});

check("P2-01 + P3-02: buildRefinementStudy records sampleIndex=0 and notebook JSON exports replayable r1/r2/r4 bundles", () => {
  const pair = buildEntry08Pair({ tau: 10, steps: 32, seed: 7, samples: 2 });
  const ref = buildRefinementStudy({ tau: 10, steps: 32, seed: 7, samples: 2 });
  assert.equal(ref.ok, true);
  assert.equal(ref.sampleIndex, 0);
  assert.equal(ref.samples, 2);
  assert.equal(ref.lagTime, 0.225);
  assert.equal(ref.horizon, 0.8);
  assert.ok(ref.diff12 >= 0 && ref.diff24 >= 0);

  const nb = buildEntry08NotebookJson({ stage: "refine", prediction: 0, observation: "ok" }, pair, ref);
  assert.ok(nb.replayBundles.legacy && nb.replayBundles.hermite);
  assert.ok(nb.refinementStudy);
  assert.equal(nb.refinementStudy.sampleIndex, 0);
  assert.equal(nb.refinementStudy.diff12, ref.diff12);
  assert.equal(nb.refinementStudy.diff24, ref.diff24);
  assert.equal(nb.refinementStudy.ratio, ref.ratio);
  assert.equal(nb.refinementStudy.ratioSuppressed, ref.ratioSuppressed);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "inv08-ref-"));
  try {
    for (const k of ["r1", "r2", "r4"]) {
      const bp = path.join(tmp, k + ".bundle.json");
      fs.writeFileSync(bp, JSON.stringify(nb.refinementStudy.replayBundles[k]));
      const out = execFileSync("node", [path.join(ROOT, "cli", "fractals-cli.mjs"), "verify-receipt", bp], { encoding: "utf8" });
      assert.ok(out.includes("PASS verify-receipt"), "CLI replay failed for " + k);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

check("P3-03: Notebook JSON, formula-neutralized CSV, and displayed CLI commands run end to end", () => {
  const pair = buildEntry08Pair({ steps: 16, samples: 1, seed: 7 });
  const j = buildEntry08NotebookJson({ stage: "replay", prediction: 1, observation: "=CMD()" }, pair);
  assert.equal(j.lessonId, "entry-08");
  assert.equal(j.recipeIds.legacy, pair.legacyRun.receipt.recipeId);
  assert.equal(j.recipeIds.hermite, pair.hermiteRun.receipt.recipeId);
  assert.equal("refinementStudy" in j, false, "omits refinementStudy when not supplied");

  const csv = buildEntry08NotebookCsv(pair, "=1+1");
  assert.ok(csv.includes("'=1+1"), "formula-like note must be neutralized in CSV");
  assert.ok(csv.includes(pair.legacyRun.receipt.resultHash));
  assert.ok(csv.includes(pair.hermiteRun.receipt.resultHash));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "inv08-cli-"));
  try {
    fs.writeFileSync(path.join(tmp, "entry-08-investigation-notebook.json"), JSON.stringify(j, null, 2) + "\n");
    const m = pair.cliCommands.extractBundles.match(/^node -e "(.*)"$/);
    assert.ok(m, "extractBundles command matches node -e format");
    const inlineCode = m[1].replace(/\\n/g, "\n");
    execFileSync("node", ["-e", inlineCode], { cwd: tmp, encoding: "utf8" });
    for (const file of ["entry08-frozen.bundle.json", "entry08-hermite.bundle.json"]) {
      const out = execFileSync("node", [path.join(ROOT, "cli", "fractals-cli.mjs"), "verify-receipt", path.join(tmp, file)], { encoding: "utf8" });
      assert.ok(out.includes("PASS verify-receipt"), "CLI verify-receipt failed for " + file);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

console.log("PASS test_v27_entry08_investigation (" + passed + " checks)");
