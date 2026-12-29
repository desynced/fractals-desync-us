/* v2.6.0 audit remediation and v2.5.0 carryover regression suite.
 * Covers all 11 audit findings + 5 carryover items + invariants.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  CUSTOM_KERNELS, CUSTOM_KERNEL_IDS, CUSTOM_METHOD_CARDS, CUSTOM_RUNNER_VERSION,
  runCustomRecipe, inPicardFundamentalDomain, stepMackeyGlassFrozenDelay,
} from "../site/fractals/research/custom-runner-core.js";
import { chartSeries, buildTakeaway, KERNEL_CHART_SPEC } from "../site/fractals/research/custom-runner-compare.js";
import { INVESTIGATION_FINDINGS } from "../site/fractals/research/investigations-data.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok   " + name);
}

check("High #1 & #2: custom-runner-ui.js imports share codec and enforces draft vs immutable lastRun", () => {
  const ui = read("site/fractals/research/custom-runner-ui.js");
  assert.ok(ui.includes("encodeRecipeToUrlParam") && ui.includes("decodeRecipeFromUrlParam") && ui.includes("MAX_RECIPE_BYTES"));
  assert.ok(ui.includes("markDraftDirty") && ui.includes("lastRunStale") && ui.includes("blockedByBadLink"));
  assert.ok(ui.includes("myDraftSeq !== draftSeq"), "late worker message guard required");
});

check("High #3: Entry 04 incomplete trajectory excluded from requested-depth boundHolds", () => {
  const cut = runCustomRecipe({ kernel: "entry-04", params: { q0: [4, 4, 4, 4], steps: 64, samples: 1 } });
  assert.equal(cut.ok, true);
  assert.equal(cut.result.summary.completedSamples, 0);
  assert.equal(cut.result.summary.incompleteSamples, 1);
  assert.equal(cut.result.summary.boundHolds, null);
  assert.equal(cut.result.summary.maxCompletedSteps, 9);
  assert.equal(cut.result.rows[0].completeAtRequestedDepth, false);
  assert.equal(cut.result.rows[0].boundHolds, null);
  assert.equal(cut.result.rows[0].prefixBoundHolds, true);
  const tw = buildTakeaway(cut, "intuitive");
  assert.ok(tw.includes("0 of 1") && tw.includes("no 64-step bound"), tw);
});

check("High #4: Custom Entry 06 enforces full Picard fundamental domain predicate and exposes x,y,t", () => {
  const proj = runCustomRecipe({ kernel: "entry-06", params: { steps: 1, samples: 256, height: 0.6, seed: 7 } });
  assert.equal(proj.ok, true);
  for (const row of proj.result.rows) {
    assert.equal(typeof row.finalX, "number");
    assert.equal(typeof row.finalY, "number");
    assert.equal(typeof row.finalT, "number");
    assert.equal(typeof row.iterationExhausted, "boolean");
    if (row.inFundamentalDomain) {
      assert.ok(Math.abs(row.finalX) <= 0.5 && Math.abs(row.finalY) <= 0.5, "strip bounds violated: " + JSON.stringify(row));
      assert.ok(row.finalX > 0 || (row.finalX === 0 && row.finalY >= 0), "half-domain cut violated: " + JSON.stringify(row));
      assert.ok(row.finalX * row.finalX + row.finalY * row.finalY + row.finalT * row.finalT >= 1.0 - 1e-9);
    }
  }
  assert.equal(inPicardFundamentalDomain(0.865, 0.497, 0.919), false);
  assert.equal(inPicardFundamentalDomain(-0.1, 0.1, 1.2), false);
  assert.equal(inPicardFundamentalDomain(0.1, 0.1, 1.2), true);
});

check("High #5: Custom kernel labels, runnerVersion 1.1.0, method cards, and Entry 08 nonconstant-history lag test", () => {
  assert.equal(CUSTOM_RUNNER_VERSION, "1.1.0");
  assert.ok(!CUSTOM_KERNELS["entry-02"].title.includes("atanh"));
  assert.ok(CUSTOM_KERNELS["entry-02"].title.includes("Real Henon"));
  assert.ok(!/Phi_2|Supersingular/i.test(CUSTOM_KERNELS["entry-09"].title));
  assert.ok(CUSTOM_KERNELS["entry-08"].title.includes("lag in samples"));
  for (const id of CUSTOM_KERNEL_IDS) {
    const mc = CUSTOM_METHOD_CARDS[id];
    assert.ok(mc && mc.equation && mc.units && mc.observable && mc.stoppingRule && mc.relationToFrozen, id);
  }
  // Nonconstant history test for Entry 08: ring buffer with tau=4 must read slots in order h[0], h[1], h[2], h[3], then newly written x_1
  const hist = [0.4, 0.8, 1.2, 1.6];
  const tr = stepMackeyGlassFrozenDelay({ beta: 2.0, gamma: 1.0, tau: 4, steps: 6 }, hist, 0.9);
  assert.equal(tr.lagSamples, 3);
  assert.equal(tr.lagTime, 0.075);
  assert.deepEqual(tr.delayedTrace.slice(0, 4), hist);
  assert.notEqual(tr.delayedTrace[4], hist[0], "step 4 must read updated state written at step 0");
});

check("High #6: CLI verify-receipt checks wrapped {receipt, result} against canonical replay on row/count/order mutations", () => {
  const clean = runCustomRecipe({ kernel: "entry-04", params: { steps: 8, samples: 4, seed: 7 } });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "v26-cli-"));
  const runCli = (doc) => {
    const f = path.join(tmp, "doc.json");
    fs.writeFileSync(f, JSON.stringify(doc));
    return spawnSync(process.execPath, [path.join(ROOT, "cli/fractals-cli.mjs"), "verify-receipt", f], { encoding: "utf8", cwd: ROOT });
  };
  try {
    // 1. Standalone receipt with recipe -> PASS + explicit NOT_SUPPLIED scope
    const r0 = runCli({ ...clean.receipt, recipe: clean.recipe });
    assert.equal(r0.status, 0, r0.stdout);
    assert.ok(r0.stdout.includes("receiptReplay  PASS") && r0.stdout.includes("suppliedData   NOT_SUPPLIED"), r0.stdout);
    // 2. Valid wrapped bundle -> PASS + MATCH
    const r1 = runCli({ receipt: clean.receipt, result: structuredClone(clean.result) });
    assert.equal(r1.status, 0, r1.stdout);
    assert.ok(r1.stdout.includes("suppliedData   MATCH"), r1.stdout);
    // 3. Row value mutation -> FAIL exit 1
    const mRow = structuredClone(clean.result);
    mRow.rows[0].ratioRn = 999;
    const r2 = runCli({ receipt: clean.receipt, result: mRow });
    assert.equal(r2.status, 1, r2.stdout);
    assert.ok(r2.stdout.includes("suppliedData   MISMATCH"), r2.stdout);
    // 4. Count mutation -> FAIL exit 1
    const mCount = structuredClone(clean.result);
    mCount.rows.pop();
    const r3 = runCli({ receipt: clean.receipt, result: mCount });
    assert.equal(r3.status, 1, r3.stdout);
    // 5. Order mutation -> FAIL exit 1
    const mOrder = structuredClone(clean.result);
    mOrder.rows.reverse();
    const r4 = runCli({ receipt: clean.receipt, result: mOrder });
    assert.equal(r4.status, 1, r4.stdout);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

check("Medium #7: Unified Entry 04 Lean proof scope wording across data, HTML, docs", () => {
  const phrase = "Lean checks six exact statements over integer quaternions for FINDING-04-002.";
  const ev = INVESTIGATION_FINDINGS[0].evidenceClassification;
  assert.ok(ev.leanStatus.includes(phrase));
  for (const rel of [
    "site/learn/investigate/entry-04/index.html",
    "site/research.html",
    "site/verify.html",
    "docs/investigations/entry-04/proof.md",
  ]) {
    const txt = read(rel);
    assert.ok(txt.includes(phrase), rel + " missing unified Entry 04 Lean scope wording");
  }
});

check("Medium #8: Share payloads use #hash fragments and SW caches canonical static pages", () => {
  const ui = read("site/fractals/research/custom-runner-ui.js");
  const cmp = read("site/fractals/research/custom-runner-compare.js");
  const dw = read("site/labs-decrypt.js");
  const sw = read("site/sw.js");
  assert.ok(ui.includes("#customRunnerSection&recipe="));
  assert.ok(cmp.includes("#recipeDiffSection&recipeA="));
  assert.ok(dw.includes("#decryptWorkbench&challenge="));
  assert.ok(sw.includes("canonicalCacheKey") && sw.includes("isHtmlPagePath"));
});

check("Medium #9: Per-kernel chart specs pick meaningful metrics for all 14 kernels", () => {
  for (const id of CUSTOM_KERNEL_IDS) {
    assert.ok(KERNEL_CHART_SPEC[id] && KERNEL_CHART_SPEC[id].unit && KERNEL_CHART_SPEC[id].limitation, id);
  }
  assert.equal(chartSeries(runCustomRecipe({ kernel: "entry-04" })).key, "ratioRn");
  assert.equal(chartSeries(runCustomRecipe({ kernel: "entry-08" })).key, "span");
  assert.equal(chartSeries(runCustomRecipe({ kernel: "entry-10" })).key, "maxInvariantDrift");
  const cut = runCustomRecipe({ kernel: "entry-04", params: { q0: [4, 4, 4, 4], steps: 64, samples: 1 } });
  const cs = chartSeries(cut);
  assert.equal(cs.validCount, 0);
  assert.equal(cs.interruptedCount, 1);
  assert.equal(cs.key, "steps");
});

check("Carryover #1-5 & Low #11: labs-decrypt fixes, Zenodo v2.5.0 DOI, docs sync, and plain ASCII", () => {
  const dw = read("site/labs-decrypt.js");
  assert.ok(dw.includes("2*1*4 + 2 + 2*2*4 = 26"), "noise bound must be 26");
  assert.ok(!dw.includes("const lx ="), "unused lx must be removed");
  assert.ok(dw.includes("slotsFromBits(bits, 8, nBits)"), "out-of-order ASCII reveal must pass nBits");
  assert.ok(dw.includes("res.open = true;"), "verifySolution must auto-open #dwResearchDrawer");
  assert.ok(dw.includes("BCH [15, 7] auto-corrects <= 2"), "Honest HQC BCH subtitle missing");

  const dois = JSON.parse(read("work/release-dois.json"));
  assert.equal(dois.versions["2.5.0"].versionDoi, "10.5281/zenodo.25661376");
  assert.ok(read("CITATION.cff").includes("10.5281/zenodo.25661376"));
  assert.ok(read("README.md").includes("10.5281/zenodo.25661376"));
  assert.ok(read("README.md").includes(fs.readdirSync(path.join(ROOT, "work")).filter((f) => /^test_.*\.mjs$/.test(f)).length + " Node test suites"));
  assert.ok(/\b\d+ Node test suites\b/.test(read("HANDOFF.md")));
  assert.ok(read("lean/FractalsProofs.lean").includes("Entries 04, 07, 08, 10, 11, and 14"));

  for (const rel of [
    "site/fractals/research/custom-runner-core.js",
    "site/fractals/research/custom-runner-ui.js",
    "site/fractals/research/custom-runner-compare.js",
    "site/labs-decrypt.js",
    "cli/fractals-cli.mjs",
    "work/test_v26_audit_remediation.mjs",
  ]) {
    const txt = read(rel);
    for (let i = 0; i < txt.length; i++) {
      assert.ok(txt.charCodeAt(i) <= 127, "non-ASCII byte in " + rel + " at offset " + i);
    }
  }
});

console.log("v2.6.0 checks passed: " + passed);
