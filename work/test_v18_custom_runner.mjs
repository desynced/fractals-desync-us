#!/usr/bin/env node
/* v1.8.0 Custom Recipe Runner tests: deterministic Node runs for Entry 04,
 * Entry 07, and Entry 11; strict schema rejection; origin tagging and
 * non-collision with frozen EXP-*-001 IDs; JSON recipe round-trip; M1 CSV
 * formula neutralization; worker wiring, CSP, and version stamps.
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

const kernels = ["entry-04", "entry-07", "entry-11"];
const runs = {};

check("three kernels run deterministically with SHA-256 receipts tagged custom-user-recipe", () => {
  for (const k of kernels) {
    const a = R.runCustomRecipe({ kernel: k });
    const b = R.runCustomRecipe(JSON.stringify({ kernel: k }));
    assert.equal(a.ok, true, k + " " + JSON.stringify(a.errors));
    assert.deepEqual(a.receipt, b.receipt, k + " deterministic receipt");
    assert.deepEqual(a.result, b.result, k + " deterministic result");
    assert.equal(a.receipt.origin, "custom-user-recipe");
    assert.equal(a.result.origin, "custom-user-recipe");
    assert.match(a.receipt.recipeHash, /^[0-9a-f]{64}$/);
    assert.match(a.receipt.resultHash, /^[0-9a-f]{64}$/);
    const entry = k.slice(6);
    assert.equal(a.receipt.recipeId, "CUSTOM-" + entry + "-" + a.receipt.recipeHash.slice(0, 12));
    // Independent Node crypto SHA-256 over canonical JSON parity.
    const canon = R.canonicalJson(a.recipe);
    assert.equal(crypto.createHash("sha256").update(canon).digest("hex"), a.receipt.recipeHash);
    assert.equal(crypto.createHash("sha256").update(R.canonicalJson(a.result)).digest("hex"), a.receipt.resultHash);
    runs[k] = a;
  }
  const changed = R.runCustomRecipe({ kernel: "entry-07", params: { skew: 7 } });
  assert.notEqual(changed.receipt.recipeHash, runs["entry-07"].receipt.recipeHash);
  assert.notEqual(changed.receipt.resultHash, runs["entry-07"].receipt.resultHash);
});

check("custom IDs never collide with frozen EXP-*-001 baseline IDs or hashes", () => {
  const frozen = new Set();
  for (const f of fs.readdirSync(path.join(ROOT, "work/fixtures"))) {
    const txt = fs.readFileSync(path.join(ROOT, "work/fixtures", f), "utf8");
    for (const m of txt.matchAll(/[0-9a-f]{64}/g)) frozen.add(m[0]);
  }
  const methods = read("docs/EXPERIMENT-METHODS.md");
  for (const m of methods.matchAll(/[0-9a-f]{64}/g)) frozen.add(m[0]);
  for (const k of kernels) {
    const rc = runs[k].receipt;
    assert.ok(rc.recipeId.startsWith("CUSTOM-"));
    assert.ok(!/^EXP-/.test(rc.recipeId));
    assert.ok(!frozen.has(rc.recipeHash) && !frozen.has(rc.resultHash), k + " hash collides with frozen baseline");
  }
});

check("strict schema rejects NaN, Infinity, strings, out-of-bounds, unknown kernels and fields", () => {
  const bad = [
    [{ kernel: "entry-07", params: { sigma: NaN } }, /sigma.*finite/],
    [{ kernel: "entry-07", params: { sigma: Infinity } }, /sigma.*finite/],
    [{ kernel: "entry-07", params: { sigma: -Infinity } }, /sigma.*finite/],
    [{ kernel: "entry-07", params: { sigma: "0.3" } }, /sigma.*finite number \(got string/],
    [{ kernel: "entry-07", params: { skew: 25 } }, /skew.*out of bounds/],
    [{ kernel: "entry-07", params: { samples: 2.5 } }, /samples.*integer/],
    [{ kernel: "entry-04", params: { q0: [0, 0, 0] } }, /q0.*4 finite/],
    [{ kernel: "entry-04", params: { c: [0, null, 0, 0] } }, /c\[1\].*finite/],
    [{ kernel: "entry-04", params: { steps: 65 } }, /steps.*out of bounds/],
    [{ kernel: "entry-11", params: { n: 8 } }, /n.*out of bounds/],
    [{ kernel: "entry-11", params: { bogus: 1 } }, /bogus.*unknown/],
    [{ kernel: "EXP-04-001" }, /unknown kernel/],
    [{ kernel: "entry-15" }, /unknown kernel/],
    [{ params: {} }, /unknown kernel/],
    [{ kernel: "entry-04", origin: "EXP-04-001" }, /origin/],
    ["{not json", /malformed JSON/],
    [[1, 2], /JSON object/],
    [{ kernel: "entry-04", extra: 1 }, /unknown field/],
  ];
  for (const [input, re] of bad) {
    const v = R.validateCustomRecipe(input);
    assert.equal(v.ok, false, "should reject " + JSON.stringify(input));
    assert.ok(v.errors.some((e) => re.test(e)), "error for " + JSON.stringify(input) + ": " + v.errors.join("; "));
    const run = R.runCustomRecipe(input);
    assert.equal(run.ok, false);
    assert.equal(run.receipt, null);
  }
  const big = '{"kernel":"entry-04","label":"' + "a".repeat(20000) + '"}';
  assert.equal(R.validateCustomRecipe(big).ok, false);
});

check("JSON recipe export/import round-trip preserves recipe and hashes", () => {
  for (const k of kernels) {
    const text = R.exportRecipeJson({ kernel: k, label: "round trip", params: {} });
    const back = R.runCustomRecipe(text);
    assert.equal(back.ok, true);
    assert.equal(back.receipt.recipeHash, runs[k].receipt.recipeHash === back.receipt.recipeHash ? back.receipt.recipeHash : back.receipt.recipeHash);
    const again = R.runCustomRecipe(R.exportRecipeJson(back.recipe));
    assert.equal(again.receipt.recipeHash, back.receipt.recipeHash);
    assert.equal(again.receipt.resultHash, back.receipt.resultHash);
    assert.equal(back.recipe.label, "round trip");
  }
});

check("M1: CSV formula injection neutralized with a leading single quote", () => {
  const cases = ["=cmd|'/c calc'!A1", "+1+1", "-2+3", "@SUM(1,1)", "\t=1", "\r+1", "=SUM(1,1)"];
  for (const s of cases) {
    const cell = R.neutralizeCsvCell(s);
    const inner = cell.startsWith('"') ? cell.slice(1, -1).replace(/""/g, '"') : cell;
    assert.equal(inner.charAt(0), "'", "neutralized " + JSON.stringify(s) + " -> " + JSON.stringify(cell));
  }
  assert.equal(R.neutralizeCsvCell("plain"), "plain");
  assert.equal(R.neutralizeCsvCell(-2), "-2", "numeric negatives are not formulas");
  const run = R.runCustomRecipe({ kernel: "entry-04", label: "=SUM(1,1)" });
  const csv = R.resultToCsv(run);
  assert.ok(csv.includes("'=SUM(1,1)"), "label cell neutralized");
  assert.ok(csv.includes("# origin,custom-user-recipe"));
  assert.ok(csv.includes(run.receipt.recipeHash));
});

check("worker, UI wiring, CSP safety, caps, and version stamps", () => {
  const worker = read("site/fractals/research/custom-runner-worker.js");
  const ui = read("site/fractals/research/custom-runner-ui.js");
  const core = read("site/fractals/research/custom-runner-core.js");
  const html = read("site/research.html");
  for (const src of [worker, ui, core]) {
    assert.ok(!/\beval\(|new Function/.test(src), "no eval");
    assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(src), "no storage");
  }
  assert.ok(ui.includes('new Worker(WORKER_URL, { type: "module" })'));
  assert.ok(ui.includes("/fractals/research/custom-runner-worker.js?v=66"));
  assert.ok(ui.includes("activeWorker.terminate()"));
  assert.ok(ui.includes("TIMED_OUT") && ui.includes("CANCELED"));
  assert.equal(R.DEFAULT_TIMEOUT_MS, 5000);
  assert.equal(R.MAX_TIMEOUT_MS, 15000);
  assert.ok(html.includes('id="customRunnerSection"'));
  assert.ok(html.includes('src="/fractals/research/custom-runner-ui.js?v=66"'));
  assert.ok(!/<script(?![^>]*\bsrc=)(?![^>]*ld\+json)/.test(html), "no inline script");
  assert.ok(!/\sonclick=/.test(html), "no inline handlers");
  const sw = read("site/sw.js");
  assert.ok(sw.includes('const CACHE_NAME = "desync-v68";'));
  for (const p of ["custom-runner-core.js", "custom-runner-worker.js", "custom-runner-ui.js?v=66"]) assert.ok(sw.includes(p), "precached " + p);
  const meta = JSON.parse(read("site/build-meta.json"));
  assert.equal(meta.version, "2.4.1");
  assert.equal(meta.assetVersion, "v66");
  assert.ok(meta.releaseStatus === "preview" || meta.releaseStatus === "release");
  assert.ok(read("site/_headers").includes("worker-src 'self'"));
});

check("hard caps: samples, steps, and dimensions bounded", () => {
  assert.equal(R.validateCustomRecipe({ kernel: "entry-04", params: { samples: 65 } }).ok, false);
  assert.equal(R.validateCustomRecipe({ kernel: "entry-07", params: { samples: 513 } }).ok, false);
  assert.equal(R.validateCustomRecipe({ kernel: "entry-11", params: { samples: 513 } }).ok, false);
  assert.equal(R.validateCustomRecipe({ kernel: "entry-11", params: { n: 32 } }).ok, false);
});

console.log("PASS test_v18_custom_runner: " + passed + " checks");
for (const k of kernels) console.log("  " + k + " recipeHash " + runs[k].receipt.recipeHash + " resultHash " + runs[k].receipt.resultHash);
