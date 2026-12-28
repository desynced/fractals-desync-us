/* v2.7.0 Track 1 / P2 unit & CLI tests for versioned dispatch, receipts, and run-custom.
 * Pins a genuine v2.6.0 (1.1.0) Entry 08 receipt, tests 1.2.0 MG-HERMITE-08-v2 receipts,
 * tests closed dispatch rejections, Copy as Hermite, and CLI run-custom + verify-receipt.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  validateCustomRecipe, runCustomRecipe, copyEntry08AsHermite,
  createDefaultEntry08HermiteRecipe, encodeRecipeToUrlParam, decodeRecipeFromUrlParam,
  MG_HERMITE_METHOD_ID, CUSTOM_RUNNER_VERSION, CUSTOM_RUNNER_HERMITE_VERSION,
} from "../site/fractals/research/custom-runner-core.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(ROOT, "cli/fractals-cli.mjs");

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok   " + name);
}

// Genuine pinned v2.6.0 (1.1.0) Entry 08 receipt captured prior to v2.7.0 edits
const PINNED_110_RECIPE = {
  origin: "custom-user-recipe",
  runnerVersion: "1.1.0",
  kernel: "entry-08",
  label: "Pinned v2.6.0 legacy",
  params: { beta: 2, gamma: 1, tau: 10, steps: 64, samples: 4, seed: 7 },
};
const PINNED_110_RECIPE_HASH = "0bb45f83a696d16b88a6503b3e85bddc88a5f2121dff1b2bf02ac2f20367b299";
const PINNED_110_RESULT_HASH = "7a64586bcee493b2fe7756f9f0181f4358654261c7abe26f8cd7ec1ceda81348";

check("pinned v2.6.0 (1.1.0) Entry 08 receipt replays byte-for-byte unchanged", () => {
  const run = runCustomRecipe(PINNED_110_RECIPE);
  assert.equal(run.ok, true);
  assert.equal(run.recipe.runnerVersion, "1.1.0");
  assert.equal("methodId" in run.recipe, false);
  assert.equal("methodId" in run.result, false);
  assert.equal("methodId" in run.receipt, false);
  assert.equal(run.receipt.recipeId, "CUSTOM-08-0bb45f83a696");
  assert.equal(run.receipt.recipeHash, PINNED_110_RECIPE_HASH);
  assert.equal(run.receipt.resultHash, PINNED_110_RESULT_HASH);
});

check("unversioned legacy Entry 08 recipe normalizes to 1.1.0 without implicit upgrade", () => {
  const run = runCustomRecipe({ kernel: "entry-08", label: "Pinned v2.6.0 legacy", params: { beta: 2, gamma: 1, tau: 10, steps: 64, samples: 4, seed: 7 } });
  assert.equal(run.ok, true);
  assert.equal(run.recipe.runnerVersion, CUSTOM_RUNNER_VERSION);
  assert.equal(run.receipt.resultHash, PINNED_110_RESULT_HASH);
});

check("1.2.0 MG-HERMITE-08-v2 recipe runs and emits complete summary and receipt", () => {
  const rec = createDefaultEntry08HermiteRecipe({ label: "Lag study" });
  const run = runCustomRecipe(rec);
  assert.equal(run.ok, true);
  assert.equal(run.recipe.runnerVersion, CUSTOM_RUNNER_HERMITE_VERSION);
  assert.equal(run.recipe.methodId, MG_HERMITE_METHOD_ID);
  assert.equal(run.result.methodId, MG_HERMITE_METHOD_ID);
  assert.equal(run.receipt.methodId, MG_HERMITE_METHOD_ID);
  assert.ok(run.receipt.recipeId.startsWith("CUSTOM-08-"));
  assert.equal(run.result.summary.refinement, 1);
  assert.equal(run.result.summary.observationStride, 1);
  assert.equal(run.result.summary.lagSamples, 9);
  assert.equal(run.result.summary.lagTime, 0.225);
  assert.equal(run.result.summary.horizon, 1.6);
  // URL encode/decode round-trip preserves 1.2.0 and methodId
  const enc = encodeRecipeToUrlParam(run.recipe);
  const dec = decodeRecipeFromUrlParam(enc);
  assert.equal(dec.ok, true);
  assert.equal(dec.recipe.runnerVersion, "1.2.0");
  assert.equal(dec.recipe.methodId, MG_HERMITE_METHOD_ID);
});

check("closed dispatch rejects mismatched tuples, unknown fields, and implicit upgrades", () => {
  assert.equal(validateCustomRecipe({ kernel: "entry-08", runnerVersion: "1.2.0" }).ok, false);
  assert.equal(validateCustomRecipe({ kernel: "entry-08", methodId: MG_HERMITE_METHOD_ID }).ok, false);
  assert.equal(validateCustomRecipe({ kernel: "entry-08", runnerVersion: "1.1.0", methodId: MG_HERMITE_METHOD_ID }).ok, false);
  assert.equal(validateCustomRecipe({ kernel: "entry-04", runnerVersion: "1.2.0", methodId: MG_HERMITE_METHOD_ID }).ok, false);
  assert.equal(validateCustomRecipe({ kernel: "entry-08", runnerVersion: "1.1.0", params: { refinement: 2 } }).ok, false);
  assert.equal(validateCustomRecipe({ kernel: "entry-08", runnerVersion: "9.9.0", methodId: MG_HERMITE_METHOD_ID }).ok, false);
  assert.equal(validateCustomRecipe({ kernel: "entry-08", runnerVersion: "1.2.0", methodId: "UNKNOWN" }).ok, false);
  assert.equal(validateCustomRecipe({ kernel: "entry-08", runnerVersion: "1.2.0", methodId: MG_HERMITE_METHOD_ID, extraField: 1 }).ok, false);
});

check("copyEntry08AsHermite creates 1.2.0 draft without mutating original 1.1.0 recipe", () => {
  const orig = structuredClone(PINNED_110_RECIPE);
  const cp = copyEntry08AsHermite(orig);
  assert.equal(cp.ok, true);
  assert.equal(cp.recipe.runnerVersion, "1.2.0");
  assert.equal(cp.recipe.methodId, MG_HERMITE_METHOD_ID);
  assert.equal(cp.recipe.params.refinement, 1);
  assert.equal(cp.recipe.params.tau, 10);
  assert.equal(orig.runnerVersion, "1.1.0");
  assert.equal("methodId" in orig, false);
});

check("CLI run-custom and verify-receipt on 1.1.0 and 1.2.0 bundles + mutation rejections", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "v27-rcpt-"));
  const write = (name, obj) => {
    const p = path.join(tmp, name);
    fs.writeFileSync(p, JSON.stringify(obj, null, 2));
    return p;
  };
  const runCli = (args) => spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8" });

  try {
    const r12 = createDefaultEntry08HermiteRecipe({ label: "CLI Hermite", params: { steps: 16, samples: 4, refinement: 2 } });
    const fRec12 = write("rec12.json", r12);
    const out12 = runCli(["run-custom", fRec12]);
    assert.equal(out12.status, 0, out12.stderr);
    const bundle12 = JSON.parse(out12.stdout);
    assert.equal(bundle12.receipt.runnerVersion, "1.2.0");
    assert.equal(bundle12.receipt.methodId, MG_HERMITE_METHOD_ID);

    // Verify wrapped {recipe, result, receipt}
    const fBundle = write("bundle12.json", bundle12);
    assert.equal(runCli(["verify-receipt", fBundle]).status, 0);

    // Verify embedded receipt
    const embedded = Object.assign({}, bundle12.receipt, { recipe: bundle12.recipe });
    const fEmb = write("emb12.json", embedded);
    assert.equal(runCli(["verify-receipt", fEmb]).status, 0);

    // Mutate methodId -> schema exit 2
    const mutMethod = structuredClone(bundle12);
    mutMethod.receipt.methodId = "WRONG-METHOD";
    assert.equal(runCli(["verify-receipt", write("mutMethod.json", mutMethod)]).status, 2);

    // Mutate version -> schema exit 2
    const mutVer = structuredClone(bundle12);
    mutVer.receipt.runnerVersion = "1.1.0";
    assert.equal(runCli(["verify-receipt", write("mutVer.json", mutVer)]).status, 2);

    // Mutate result row -> mismatch exit 1
    const mutRow = structuredClone(bundle12);
    mutRow.result.rows[0].finalX += 0.001;
    assert.equal(runCli(["verify-receipt", write("mutRow.json", mutRow)]).status, 1);

    // Mutate summary -> mismatch exit 1
    const mutSum = structuredClone(bundle12);
    mutSum.result.summary.lagSamples = 999;
    assert.equal(runCli(["verify-receipt", write("mutSum.json", mutSum)]).status, 1);

    // Mutate recipeId -> mismatch exit 1
    const mutId = structuredClone(bundle12);
    mutId.receipt.recipeId = "CUSTOM-08-000000000000";
    assert.equal(runCli(["verify-receipt", write("mutId.json", mutId)]).status, 1);

    // Disagreeing recipe copies -> mismatch exit 1
    const mutCopy = structuredClone(bundle12);
    mutCopy.recipe.label = "Changed copy";
    assert.equal(runCli(["verify-receipt", write("mutCopy.json", mutCopy)]).status, 1);

    // Ambiguous wrapper field -> schema exit 2
    const ambig = Object.assign({}, bundle12, { extraWrapper: true });
    assert.equal(runCli(["verify-receipt", write("ambig.json", ambig)]).status, 2);

    // Invalid recipe to run-custom -> schema exit 2
    const badRec = write("bad.json", { kernel: "entry-08", runnerVersion: "1.2.0" });
    assert.equal(runCli(["run-custom", badRec]).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

console.log("PASS test_v27_receipts (" + passed + " checks)");
