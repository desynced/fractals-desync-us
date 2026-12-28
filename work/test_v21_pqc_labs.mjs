/* v2.1.0 PQC Failure Labs regression suite.
 * Unit and math checks for the five toy lab models, deterministic seeded
 * checks, finite outputs, regime checks, and Entry 07/11/13/14 ?recipe= URL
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
  "entry-14": { kernel: "entry-14", label: "PQC Failure Lab 5: UOV oil subspace toy", params: { vinegarDim: 4, oilDim: 4, whip: 0.5, samples: 32, seed: 7 } },
};

check("Entry 07/11/13/14 ?recipe= links use the live encoding and decode cleanly", () => {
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
  assert.ok(ui.includes('"/research#customRunnerSection&recipe=" + enc'), "UI should build /research#customRunnerSection&recipe= links");
  const labs = readFileSync(join(ROOT, "site/labs.js"), "utf8");
  assert.ok(labs.includes('"/research#customRunnerSection&recipe="'), "labs.js should forward recipe= to /research #hash");
});


check("lab 5 deterministic, finite, and Oil line vanishes", () => {
  const a = M.lab5State({ flaw: false, mix: 100, samples: 160, seed: 7 });
  const b = M.lab5State({ flaw: false, mix: 100, samples: 160, seed: 7 });
  assert.deepEqual(a, b);
  finiteDeep(a, "lab5");
  finiteDeep(M.lab5State({ flaw: true, mix: 100, samples: 400, seed: 3 }), "lab5flaw");
  assert.equal(a.maxOilResidual, 0, "Q must vanish on the Oil line (uov_oil_vanishes)");
  for (let o = -2; o <= 2; o += 0.5) assert.equal(M.lab5SecretQ(0, o), 0);
  // Polar form is linear in the Oil variable: Q(v, o1) - Q(v, o2) scales with o1 - o2.
  const v = 0.37;
  const d1 = M.lab5SecretQ(v, 1.2) - M.lab5SecretQ(v, 0.2);
  const d2 = M.lab5SecretQ(v, 2.2) - M.lab5SecretQ(v, 0.2);
  assert.ok(Math.abs(d2 - 2 * d1) < 1e-12, "polar form not linear in Oil");
});

check("lab 5 spec mixing hides the Oil line; injected flaw exposes it", () => {
  const spec = M.lab5State({ flaw: false, mix: 100, samples: 80, seed: 7 });
  assert.equal(spec.exposed, false);
  assert.ok(Math.abs(spec.theta) > 0.5);
  assert.match(spec.regime, /^hidden/);
  const flaw = M.lab5State({ flaw: true, mix: 100, samples: 80, seed: 7 });
  assert.equal(flaw.exposed, true);
  assert.equal(flaw.whip, 0);
  assert.equal(flaw.theta, 0);
  assert.match(flaw.regime, /^exposed/);
  const weak = M.lab5State({ flaw: false, mix: 0, samples: 80, seed: 7 });
  assert.equal(weak.exposed, true, "zero mixing should expose the Oil basis");
  let prev = -1;
  for (const mix of [0, 25, 50, 75, 100]) {
    const s = M.lab5State({ flaw: false, mix, samples: 40, seed: 7 });
    assert.ok(s.theta >= prev);
    prev = s.theta;
    if (mix > 0) assert.equal(s.exposed, false);
  }
});

check("lab 5 Entry 14 ?recipe= round-trip through the research runner URL", () => {
  const recipe = RECIPES["entry-14"];
  const param = encodeRecipeToUrlParam(recipe);
  const url = new URL("https://fractals.desync.us/research?recipe=" + encodeURIComponent(param) + "#customRunnerSection");
  assert.equal(url.hash, "#customRunnerSection");
  const dec = decodeRecipeFromUrlParam(url.searchParams.get("recipe"));
  assert.equal(dec.ok, true);
  assert.equal(dec.recipe.kernel, "entry-14");
  assert.deepEqual(dec.recipe, validateCustomRecipe(recipe).recipe);
  const again = encodeRecipeToUrlParam(dec.recipe);
  assert.equal(again, param);
  const run = runCustomRecipe(dec.recipe);
  assert.ok(run && run.receipt && run.receipt.recipeHash);
  const ui = readFileSync(join(ROOT, "site/learn/pqc-failure-labs.js"), "utf8");
  assert.ok(ui.includes('"entry-14"'));
  const html = readFileSync(join(ROOT, "site/learn/pqc.html"), "utf8");
  assert.ok(html.includes('data-recipe-link="entry-14"'));
  assert.ok(html.includes('data-share-recipe="entry-14"'));
  assert.ok(html.includes("UOV/MAYO Oil"));
});

check("five-lab layout: segmented switches, auditor checklists, start-here demo link", () => {
  const html = readFileSync(join(ROOT, "site/learn/pqc.html"), "utf8");
  for (let i = 1; i <= 5; i++) {
    assert.ok(html.includes('data-seg-spec="' + i + '"'), "missing spec segment " + i);
    assert.ok(html.includes('data-seg-flaw="' + i + '"'), "missing flaw segment " + i);
  }
  assert.equal(html.split("<h4>Auditor's Checklist</h4>").length - 1, 5);
  assert.equal((html.match(/Share This Failure/g) || []).length, 4);
  for (const label of ["ML-KEM Rounding", "ML-DSA Rejection", "HQC Cliff", "SIDH Splitting", "UOV/MAYO Oil"]) {
    assert.ok(html.includes(label), "missing tab " + label);
  }
  const css = readFileSync(join(ROOT, "site/learn/pqc.css"), "utf8");
  assert.ok(css.includes("minmax(0, 0.9fr) minmax(0, 1.7fr) minmax(0, 1fr)"));
  const index = readFileSync(join(ROOT, "site/index.html"), "utf8");
  assert.ok(index.includes('href="/learn/pqc#demo">PQC'), "Start Here PQC button should point at /learn/pqc#demo");
});

check("page wiring: booth target, tabs, CSP-safe DOM, zero storage", () => {
  const html = readFileSync(join(ROOT, "site/learn/pqc.html"), "utf8");
  assert.ok(html.includes('id="demo"'));
  assert.equal((html.match(/role="tab"/g) || []).length, 5);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 5);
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
  assert.ok(sw.includes("/learn/pqc-failure-labs.js?v=69"));
  assert.ok(sw.includes("/learn/pqc-failure-labs-model.js"));
  assert.ok(sw.includes("const INSTALL_CONCURRENCY = 10;"));
  assert.ok(sw.includes('const CACHE_NAME = "desync-v71";') || sw.includes('const CACHE_NAME = "desync-v71";'));
});

check("H2: Lab 5 Oil-block entry is the Oil y^2 block", () => {
  assert.equal(M.lab5OilBlockEntry(0), 0);
  assert.ok(Math.abs(M.lab5OilBlockEntry(M.LAB5_MAX_ANGLE)) > 0.5);
  assert.equal(M.lab5OilBlockEntry(0.4), M.lab5PublicQ(0, 1, 0.4));
});

check("M1: Lab 1 empty implementation range and true exact safe range", () => {
  const bug = M.lab1Boundaries(2, true);
  assert.equal(bug.implEmpty, true, "d=2 with off-by-one should have no implementation safe range at e=0");
  assert.equal(bug.exactLo, -15);
  assert.equal(bug.exactHi, 15);
  assert.equal(M.lab1ExactDecode(16, 64), 0, "tie at 16 decodes to 0");
  assert.equal(M.lab1ExactDecode(17, 64), 1);
  assert.equal(M.lab1ExactDecode(47, 64), 1);
  assert.equal(M.lab1ExactDecode(48, 64), 0, "tie at 48 decodes to 0");
  for (let d = 2; d <= 6; d++) {
    assert.equal(M.lab1Boundaries(d, false).implEmpty, false, "spec path safe at e=0 for d=" + d);
  }
  assert.equal(M.lab1Boundaries(4, true).implEmpty, false);
  const ui = readFileSync(join(ROOT, "site/learn/pqc-failure-labs.js"), "utf8");
  assert.ok(ui.includes("if (!b1.implEmpty) {"), "renderer should skip the implementation box when empty");
});

check("M2: dynamic recipe encoding reflects the live flaw state", async () => {
  const L = await import("../site/learn/pqc-failure-labs.js");
  const cases = [
    ["lab1", { d: 4, offByOne: false }, { d: 2, offByOne: true }, "entry-07"],
    ["lab3", { w: 1 }, { w: 5 }, "entry-11"],
    ["lab4", { guess: 20 }, { guess: 62 }, "entry-13"],
    ["lab5", { flaw: false, mix: 100 }, { flaw: true, mix: 100 }, "entry-14"],
  ];
  for (const [lab, safe, flaw, kernel] of cases) {
    const a = L.liveLabRecipe(lab, safe);
    const b = L.liveLabRecipe(lab, flaw);
    assert.equal(a.kernel, kernel);
    assert.equal(validateCustomRecipe(a).ok, true, lab + " safe recipe invalid: " + validateCustomRecipe(a).errors.join("; "));
    assert.equal(validateCustomRecipe(b).ok, true, lab + " flaw recipe invalid: " + validateCustomRecipe(b).errors.join("; "));
    const pa = encodeRecipeToUrlParam(a);
    const pb = encodeRecipeToUrlParam(b);
    assert.notEqual(pa, pb, lab + " flaw state did not change the shared recipe");
    assert.deepEqual(decodeRecipeFromUrlParam(pb).recipe.params, validateCustomRecipe(b).recipe.params);
  }
  assert.equal(L.liveLabRecipe("lab3", { w: 8 }).params.errorWeight, 6, "w is clamped to the Entry 11 max");
  assert.equal(L.liveLabRecipe("lab5", { flaw: false, mix: 0 }).params.whip, 0);
  assert.equal(L.liveLabRecipe("lab5", { flaw: false, mix: 50 }).params.whip, 0.5);
  assert.equal(L.liveLabRecipe("lab4", { guess: 62 }).params.delta, 0);
  const ui = readFileSync(join(ROOT, "site/learn/pqc-failure-labs.js"), "utf8");
  assert.ok(ui.includes("liveLabRecipe(lab, liveShareState[lab]())"), "share click should encode live state");
  assert.ok(ui.includes("demo-lab"), "deep link support missing");
  const html = readFileSync(join(ROOT, "site/learn/pqc.html"), "utf8");
  assert.ok(html.includes('data-share-link="/learn/pqc#demo-lab2">Copy Lab Link</button>'));
  for (const lab of ["lab1", "lab3", "lab4", "lab5"]) assert.ok(html.includes('data-share-lab="' + lab + '"'), "missing live share marker " + lab);
});

check("L1/L2: slider sync hooks, Lab 5 DOM order, Entry 14 Whip 0 regime", () => {
  const ui = readFileSync(join(ROOT, "site/learn/pqc-failure-labs.js"), "utf8");
  assert.ok(ui.includes("panel.pqcSetSegment(Number(wInput.value) >= 4)"));
  assert.ok(ui.includes("panel.pqcSetSegment(Number(gInput.value) === Model.LAB4_SECRET_GUESS)"));
  assert.ok(ui.includes("flaw = Number(mixInput.value) === 0;"));
  const html = readFileSync(join(ROOT, "site/learn/pqc.html"), "utf8");
  const p5 = html.indexOf('data-lab-panel="lab5"');
  const c5 = html.indexOf("data-lab5-canvas", p5);
  const k5 = html.indexOf('class="pqc-lab-controls"', p5);
  assert.ok(c5 > 0 && c5 < k5, "Lab 5 canvas should come before its controls");
  assert.equal((html.match(/Share This Failure/g) || []).length, 4);
  const presets = readFileSync(join(ROOT, "site/fractals/research/custom-runner-ui.js"), "utf8");
  assert.ok(presets.includes('{ label: "Whip 0 (Exposed Oil Basis)", regime: "broken", params: { whip: 0 } }'));
  const model = readFileSync(join(ROOT, "site/learn/pqc-failure-labs-model.js"), "utf8");
  assert.ok(model.includes("five post-quantum failure"));
});

console.log("PASS test_v21_pqc_labs: " + passed + " checks");
