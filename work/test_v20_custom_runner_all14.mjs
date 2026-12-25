#!/usr/bin/env node
/* v2.0.0 Custom Recipe Runner all-14 parity & hardening regression suite:
 * - Deterministic execution and SHA-256 receipts for all 14 entries (01..14)
 * - H1-new: Entry 11 100% weight-1 recovery across both e_0 and e_1
 * - L1-new: strict runnerVersion validation
 * - M3-new: bounded file size check and raw-text validation in UI
 * - Zero-storage ?recipe= URL sharing round-trip reproducing exact hashes
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const R = await import(pathToFileURL(path.join(ROOT, "site/fractals/research/custom-runner-core.js")).href);

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log("ok   " + name);
}

const ALL_14 = Array.from({ length: 14 }, (_, i) => "entry-" + String(i + 1).padStart(2, "0"));

check("all 14 kernels (entry-01..entry-14) registered and exposed in UI select", () => {
  assert.deepEqual([...R.CUSTOM_KERNEL_IDS], ALL_14);
  const html = read("site/research.html");
  for (const k of ALL_14) {
    assert.ok(html.includes('value="' + k + '"'), "research.html missing option for " + k);
  }
  assert.ok(html.includes('id="customShareBtn"'), "research.html missing Copy Share Link button");
});

check("all 14 kernels run deterministically with SHA-256 parity and custom-user-recipe origin", () => {
  const seenHashes = new Set();
  for (const k of ALL_14) {
    const a = R.runCustomRecipe({ kernel: k, label: "parity-" + k });
    const b = R.runCustomRecipe(JSON.stringify({ kernel: k, label: "parity-" + k }));
    assert.equal(a.ok, true, k + " failed: " + JSON.stringify(a.errors));
    assert.deepEqual(a.receipt, b.receipt, k + " receipt mismatch");
    assert.deepEqual(a.result, b.result, k + " result mismatch");
    assert.equal(a.receipt.origin, "custom-user-recipe");
    const entry = k.slice(6);
    assert.equal(a.receipt.recipeId, "CUSTOM-" + entry + "-" + a.receipt.recipeHash.slice(0, 12));
    assert.equal(crypto.createHash("sha256").update(R.canonicalJson(a.recipe)).digest("hex"), a.receipt.recipeHash);
    assert.equal(crypto.createHash("sha256").update(R.canonicalJson(a.result)).digest("hex"), a.receipt.resultHash);
    assert.ok(a.result.rows.length > 0, k + " produced empty rows");
    const csv = R.resultToCsv(a);
    assert.ok(csv.includes("# origin,custom-user-recipe"));
    assert.ok(csv.includes(a.receipt.resultHash));
    assert.ok(!seenHashes.has(a.receipt.recipeHash), "duplicate recipeHash across kernels");
    seenHashes.add(a.receipt.recipeHash);
  }
});

check("H1-new: Entry 11 recovers 100% of weight-1 errors across both e_0 and e_1", () => {
  const run = R.runCustomRecipe({
    kernel: "entry-11",
    params: { n: 15, errorWeight: 1, maxIterations: 10, samples: 30, seed: 7 },
  });
  assert.equal(run.ok, true);
  assert.equal(run.result.summary.recovered, 30, "expected 30/30 weight-1 recovery, got " + run.result.summary.recovered);
  for (const row of run.result.rows) {
    assert.equal(row.recovered, true, "sample " + row.sample + " failed to recover");
    assert.equal(row.syndromeWeightAfter, 0, "sample " + row.sample + " non-zero syndrome");
  }
});

check("L1-new: runnerVersion must match CUSTOM_RUNNER_VERSION when present", () => {
  assert.equal(R.validateCustomRecipe({ kernel: "entry-04", runnerVersion: R.CUSTOM_RUNNER_VERSION }).ok, true);
  for (const badVer of ["0.9.0", "2.0.0", "", 1, null, {}]) {
    const v = R.validateCustomRecipe({ kernel: "entry-04", runnerVersion: badVer });
    assert.equal(v.ok, false, "should reject runnerVersion=" + JSON.stringify(badVer));
    assert.ok(v.errors.some((e) => /runnerVersion/.test(e)), "expected runnerVersion error");
  }
});

check("M3-new: custom-runner-ui.js enforces file.size <= MAX_RECIPE_BYTES before file.text() and validates raw text", () => {
  const ui = read("site/fractals/research/custom-runner-ui.js");
  const sizeIdx = ui.indexOf("file.size > MAX_RECIPE_BYTES");
  const textIdx = ui.indexOf("file.text()");
  assert.ok(sizeIdx > 0 && textIdx > sizeIdx, "file.size check must precede file.text()");
  assert.ok(ui.includes("validateCustomRecipe(text)"), "importRecipeText must pass raw text to validateCustomRecipe");
  const fnBody = ui.slice(ui.indexOf("function importRecipeText"), ui.indexOf("function buildShareUrl"));
  assert.ok(!fnBody.includes("JSON.parse"), "importRecipeText must not call JSON.parse before validateCustomRecipe");
});

check("zero-storage ?recipe= URL sharing round-trip reproduces exact recipeHash and resultHash", () => {
  for (const recipe of [
    { kernel: "entry-04", label: "share-04", params: { steps: 6, samples: 4, seed: 19 } },
    { kernel: "entry-11", label: "share-11", params: { n: 15, errorWeight: 1, samples: 12, seed: 7 } },
    { kernel: "entry-14", label: "share-14", params: { vinegarDim: 4, oilDim: 3, whip: 0.25, samples: 8, seed: 5 } },
  ]) {
    const direct = R.runCustomRecipe(recipe);
    const param = R.encodeRecipeToUrlParam(recipe);
    assert.match(param, /^[A-Za-z0-9-_]+$/, "URL param is base64url");
    const decoded = R.decodeRecipeFromUrlParam(param);
    assert.equal(decoded.ok, true, "decode failed: " + JSON.stringify(decoded.errors));
    const viaUrl = R.runCustomRecipe(decoded.recipe);
    assert.equal(viaUrl.receipt.recipeHash, direct.receipt.recipeHash);
    assert.equal(viaUrl.receipt.resultHash, direct.receipt.resultHash);
  }
  // Negative tests for ?recipe= param
  assert.equal(R.decodeRecipeFromUrlParam("").ok, false);
  assert.equal(R.decodeRecipeFromUrlParam("!!!not-base64!!!").ok, false);
  assert.equal(R.decodeRecipeFromUrlParam("a".repeat(30000)).ok, false);
  const badEncoded = Buffer.from(JSON.stringify({ kernel: "entry-99" })).toString("base64url");
  assert.equal(R.decodeRecipeFromUrlParam(badEncoded).ok, false);
});

console.log("PASS test_v20_custom_runner_all14: " + passed + " checks");
