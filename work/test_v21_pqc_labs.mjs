/* v2.1.0 PQC Failure Labs regression suite.
 * Unit and math checks for the four toy lab models, deterministic seeded
 * checks, finite outputs, regime checks, and Entry 07/11/13 ?recipe= URL
 * validation. Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as M from "../site/learn/pqc-failure-labs-model.js";
import {
  encodeRecipeToUrlParam,
  decodeRecipeFromUrlParam,
  validateCustomRecipe,
  runCustomRecipe,
} from "../site/fractals/research/custom-runner-core.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("PASS " + name);
}

function finiteDeep(v, path) {
  if (typeof v === "number") assert.ok(Number.isFinite(v), "non-finite at " + path + ": " + v);
  else if (Array.isArray(v)) v.forEach((x, i) => finiteDeep(x, path + "[" + i + "]"));
  else if (v && typeof v === "object") for (const k of Object.keys(v)) finiteDeep(v[k], path + "." + k);
}

check("lab 1 deterministic for a fixed seed", () => {
  const a = M.lab1SampleCloud({ d: 3, offByOne: false, count: 300, seed: 7 });
  const b = M.lab1SampleCloud({ d: 3, offByOne: false, count: 300, seed: 7 });
  assert.deepEqual(a, b);
});

check("lab 1 failure rate falls as compression bit depth rises, and stays finite", () => {
  let prev = Infinity;
  for (let d = 2; d <= 6; d++) {
    const r = M.lab1SampleCloud({ d, offByOne: false, count: 1000, seed: 7 });
    finiteDeep(r, "lab1");
    assert.equal(r.exactFailures, 0, "exact oracle should decode the toy noise");
    assert.ok(r.failureRate <= prev + 1e-12, "failure rate rose from d=" + (d - 1) + " to d=" + d);
    prev = r.failureRate;
  }
  const coarse = M.lab1SampleCloud({ d: 2, count: 1000, seed: 7 }).failureRate;
  const fine = M.lab1SampleCloud({ d: 6, count: 1000, seed: 7 }).failureRate;
  assert.ok(coarse > 0.5, "coarse compression should fail often, got " + coarse);
  assert.ok(fine < 0.05, "fine compression should rarely fail, got " + fine);
});

check("lab 1 off-by-one bug increases the failure rate at every bit depth", () => {
  for (let d = 2; d <= 6; d++) {
    const ok = M.lab1SampleCloud({ d, offByOne: false, count: 1000, seed: 11 }).failureRate;
    const bug = M.lab1SampleCloud({ d, offByOne: true, count: 1000, seed: 11 }).failureRate;
    assert.ok(bug > ok, "off-by-one did not increase failures at d=" + d + ": " + bug + " vs " + ok);
  }
});

check("lab 1 boundaries: compressed safe range is inside the exact Voronoi range", () => {
  for (let d = 2; d <= 6; d++) {
    const b = M.lab1Boundaries(d, false);
    finiteDeep(b, "bounds");
    assert.ok(b.implLo >= b.exactLo && b.implHi <= b.exactHi);
  }
});

check("lab 2 deterministic and finite", () => {
  const a = M.lab2SignatureCloud({ rejection: true, n: 200, seed: 7 });
  const b = M.lab2SignatureCloud({ rejection: true, n: 200, seed: 7 });
  assert.deepEqual(a, b);
  finiteDeep(a, "lab2");
  finiteDeep(M.lab2SignatureCloud({ rejection: false, n: 500, seed: 3 }), "lab2off");
});

check("lab 2 rejection OFF drifts toward s; rejection ON stays centered", () => {
  for (const n of [10, 50, 200, 500]) {
    const on = M.lab2SignatureCloud({ rejection: true, n, seed: 7 });
    const off = M.lab2SignatureCloud({ rejection: false, n, seed: 7 });
    assert.equal(on.points.length, n);
    assert.equal(off.points.length, n);
    assert.ok(off.towardSecret > 0.2, "OFF drift toward s too small at n=" + n + ": " + off.towardSecret);
    assert.ok(Math.abs(on.towardSecret) < 0.15, "ON centroid not centered at n=" + n + ": " + on.towardSecret);
    assert.ok(off.towardSecret > on.towardSecret + 0.2);
    for (const p of on.points) {
      assert.ok(Math.abs(p.x) <= on.bound + 1e-12 && Math.abs(p.y) <= on.bound + 1e-12, "accepted point outside safe box");
    }
  }
});

check("lab 3 deterministic, finite, matches Entry 11 schedule behavior", () => {
  const a = M.lab3FailureCurve({ samples: 60, seed: 7 });
  const b = M.lab3FailureCurve({ samples: 60, seed: 7 });
  assert.deepEqual(a, b);
  finiteDeep(a, "lab3");
  assert.equal(a.codeLength, 30);
  assert.equal(a.curve[0].failureRate, 0, "weight 1 should always decode");
});

check("lab 3 high error weight crosses the decoding cliff", () => {
  const c = M.lab3FailureCurve({ samples: 60, seed: 7 }).curve;
  const low = c.find((x) => x.w === 1).failureRate;
  const high = c.find((x) => x.w === 6).failureRate;
  assert.ok(high >= 0.9, "high weight failure rate " + high);
  assert.ok(high > low + 0.5);
  for (let i = 1; i < c.length; i++) assert.ok(c[i].failureRate >= c[i - 1].failureRate - 0.1, "curve not broadly increasing");
  const demoLow = M.lab3Demo({ w: 1, seed: 7 });
  assert.equal(demoLow.trace.recovered, true);
  const demoHigh = M.lab3Demo({ w: 6, seed: 7 });
  assert.equal(demoHigh.trace.recovered, false);
  finiteDeep(demoHigh, "demo");
});

check("lab 4 split only at the matching guess; neck grows with mismatch", () => {
  const match = M.lab4State(M.LAB4_SECRET_GUESS);
  assert.equal(match.split, true);
  assert.equal(match.neck, 0);
  let prev = 0;
  for (let g = M.LAB4_SECRET_GUESS + 1; g <= M.LAB4_GUESS_MAX; g++) {
    const s = M.lab4State(g);
    finiteDeep(s, "lab4");
    assert.equal(s.split, false);
    assert.ok(s.neck >= prev);
    prev = s.neck;
  }
  for (const g of [0, 20, 61, 63, 100]) assert.equal(M.lab4State(g).split, false);
  assert.equal(M.lab4State(-5).guess, 0);
  assert.equal(M.lab4State(999).guess, 100);
  finiteDeep(M.lab4Curve(101), "curve");
});

const RECIPES = {
  "entry-07": { kernel: "entry-07", label: "PQC Failure Lab 1: LWE decoding toy", params: { skew: 6, sigma: 0.3, samples: 64, seed: 7 } },
  "entry-11": { kernel: "entry-11", label: "PQC Failure Lab 3: HQC bit flipping toy", params: { n: 15, errorWeight: 2, maxIterations: 10, samples: 64, seed: 7 } },
  "entry-13": { kernel: "entry-13", label: "PQC Failure Lab 4: Richelot splitting toy", params: { delta: 0.15, steps: 8, samples: 32, seed: 7 } },
};

check("Entry 07/11/13 ?recipe= links use the live encoding and decode cleanly", () => {
  const ui = readFileSync(join(ROOT, "site/learn/pqc-failure-labs.js"), "utf8");
  for (const k of Object.keys(RECIPES)) {
    const param = encodeRecipeToUrlParam(RECIPES[k]);
    assert.match(param, /^[A-Za-z0-9_-]+$/);
    const dec = decodeRecipeFromUrlParam(param);
    assert.equal(dec.ok, true, k + " decode failed");
    assert.equal(dec.recipe.kernel, k);
    const v = validateCustomRecipe(RECIPES[k]);
    assert.equal(v.ok, true);
    assert.deepEqual(dec.recipe, v.recipe);
    const url = new URL("https://fractals.desync.us/labs?recipe=" + encodeURIComponent(param));
    const round = decodeRecipeFromUrlParam(url.searchParams.get("recipe"));
    assert.equal(round.ok, true);
    const r1 = runCustomRecipe(dec.recipe);
    const r2 = runCustomRecipe(round.recipe);
    assert.equal(r1.receipt.recipeHash, r2.receipt.recipeHash);
    assert.equal(r1.receipt.resultHash, r2.receipt.resultHash);
    assert.ok(ui.includes('"' + k + '"'), "UI missing recipe for " + k);
  }
  assert.ok(ui.includes('"/labs" + q') || ui.includes('"/labs"'), "UI should build /labs?recipe links");
  const labs = readFileSync(join(ROOT, "site/labs.js"), "utf8");
  assert.ok(labs.includes('"/research?recipe="'), "labs.js should forward ?recipe= to /research");
});

check("page wiring: booth target, tabs, CSP-safe DOM, zero storage", () => {
  const html = readFileSync(join(ROOT, "site/learn/pqc.html"), "utf8");
  assert.ok(html.includes('id="demo"'));
  assert.equal((html.match(/role="tab"/g) || []).length, 4);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 4);
  assert.ok(html.includes('role="tablist"'));
  const files = ["site/learn/pqc.html", "site/learn/pqc-failure-labs.js", "site/learn/pqc-failure-labs-model.js", "site/learn/pqc.css", "site/labs.js"];
  for (const f of files) {
    const t = readFileSync(join(ROOT, f), "utf8");
    assert.ok(!/(localStorage|sessionStorage)\s*[.[=]|document\.cookie\s*=/.test(t), f + " uses storage");
    if (f.endsWith(".js") && f !== "site/labs.js") assert.ok(!/\.innerHTML\b|insertAdjacentHTML|\beval\(/.test(t), f + " uses unsafe HTML");
    assert.ok(!/\son[a-z]+\s*=\s*"/.test(t) || f.endsWith(".css"), f + " has inline handler");
    for (let i = 0; i < t.length; i++) assert.ok(t.charCodeAt(i) < 128, f + " non-ASCII at " + i);
  }
  const scripts = html.match(/<script\b[^>]*>/g) || [];
  for (const s of scripts) assert.ok(/src=|application\/ld\+json/.test(s), "inline script: " + s);
  const sw = readFileSync(join(ROOT, "site/sw.js"), "utf8");
  assert.ok(sw.includes("/learn/pqc-failure-labs.js?v=60"));
  assert.ok(sw.includes("/learn/pqc-failure-labs-model.js"));
  assert.ok(sw.includes("const INSTALL_CONCURRENCY = 10;"));
  assert.ok(sw.includes('const CACHE_NAME = "desync-v62";') || sw.includes('const CACHE_NAME = "desync-v63";'));
});

console.log("PASS test_v21_pqc_labs: " + passed + " checks");
