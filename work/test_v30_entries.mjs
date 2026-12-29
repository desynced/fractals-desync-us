/* Regression checks for v3.0.0 Entries 15-18 mathematical integrity,
 * LaTeX exports, disclosures, CLI formatting, and safe DOM construction.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { fheMetrics, fheNoiseAtDepth } from "../site/fractals/fhe-noise-budget-cliff/math.js";
import { falconMetrics, gramSchmidtStats } from "../site/fractals/falcon-fndsa-lattice/math.js";
import { TROPICAL_COEFFS, tropicalPoly, tropicalPadicMetrics } from "../site/fractals/tropical-padic-tree/math.js";
import { parseRecipeJson, recipeToCliParams } from "../site/fractals/recipe.js";
import { MATH_SCOPE } from "../site/fractals/math-scope.js";
import { TOURS } from "../site/fractals/tours-data.js";
import { INVARIANTS } from "../site/fractals/invariants.js";
import { fractals } from "../site/fractals/registry.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log("ok  ", name);
}

check("Entry 17: no contradiction between decodable, roundTripOk, and status across all integer depths 0..12", () => {
  for (let L = 0; L <= 12; L++) {
    const m = fheMetrics(L, 3.2, 0);
    assert.equal(m.decodable, m.withinBudget && m.roundTripOk, "depth=" + L + " decodable must match withinBudget && roundTripOk");
    if (!m.roundTripOk) {
      assert.notEqual(m.status, "CLEAN", "depth=" + L + " must never report CLEAN when roundTripOk is false");
      assert.equal(m.decodable, false, "depth=" + L + " must never report decodable=true when roundTripOk is false");
    }
  }
  // Depth 8 used to be contradictory (budget held while the round trip failed
  // because of a hidden 0.12 scale). Both checks now use the decoding limit
  // Q/(2t) = 2048, so the round trip succeeds while the budget holds.
  const d8 = fheMetrics(8, 3.2, 0);
  assert.equal(d8.withinBudget, true);
  assert.equal(d8.roundTripOk, true);
  assert.equal(d8.decodable, true);
  assert.equal(d8.status, "CLEAN");
});

check("Entry 17: exceeded budget reports BUDGET_EXCEEDED even when toy round trip succeeds", () => {
  // After wrapping past Q = 65536 the round trip can succeed again while the budget is exceeded.
  const m = fheMetrics(12, 6.55, 0);
  assert.equal(m.withinBudget, false);
  assert.equal(m.roundTripOk, true);
  assert.equal(m.decodable, false);
  assert.equal(m.status, "BUDGET_EXCEEDED");
  const derivation = MATH_SCOPE["fhe-noise-budget-cliff"].derivation.join(" ");
  assert.ok(derivation.includes("after the noise wraps past whole multiples of Q the round trip can succeed again"));
  assert.ok(derivation.includes("The status is CLEAN only when both withinBudget and roundTripOk hold."));
});

check("All 18 MATH_SCOPE LaTeX strings contain zero ASCII control characters and preserve commands", () => {
  const slugs = Object.keys(MATH_SCOPE);
  assert.equal(slugs.length, 18);
  for (const slug of slugs) {
    const lx = MATH_SCOPE[slug].latex;
    assert.equal(typeof lx, "string", slug + " missing latex string");
    assert.ok(!/[\x00-\x1f]/.test(lx), slug + " latex contains ASCII control char: " + JSON.stringify(lx));
  }
  assert.ok(MATH_SCOPE["slh-dsa-hypertree"].latex.includes("\\parallel") && MATH_SCOPE["slh-dsa-hypertree"].latex.includes("\\qquad") && MATH_SCOPE["slh-dsa-hypertree"].latex.includes("\\text{exp}"));
  assert.ok(MATH_SCOPE["falcon-fndsa-lattice"].latex.includes("\\qquad") && MATH_SCOPE["falcon-fndsa-lattice"].latex.includes("\\delta(B)") && MATH_SCOPE["falcon-fndsa-lattice"].latex.includes("\\frac{"));
  assert.ok(MATH_SCOPE["fhe-noise-budget-cliff"].latex.includes("\\qquad") && MATH_SCOPE["fhe-noise-budget-cliff"].latex.includes("\\max") && MATH_SCOPE["fhe-noise-budget-cliff"].latex.includes("\\frac{Q/(2t)}"));
  assert.ok(MATH_SCOPE["tropical-padic-tree"].latex.includes("\\mathrm{trop}") && MATH_SCOPE["tropical-padic-tree"].latex.includes("\\qquad") && MATH_SCOPE["tropical-padic-tree"].latex.includes("\\le"));
});

check("Entry 16: integer NTRU determinant invariant narrowed to constructed integer basis", () => {
  const inv16 = INVARIANTS.find((x) => x.id === "16-falcon-ntru-det");
  assert.ok(inv16);
  assert.ok(inv16.evaluation.includes("constructed integer NTRU basis"));
  assert.ok(inv16.evaluation.includes("schematic"));
  const m = falconMetrics(0, 1.15, 12289);
  assert.equal(m.det, 12289);
  assert.equal(m.detExact, true);
});

check("Entry 18: schematic Bruhat-Tits disclosure and Float64 vs exact integer distinction", () => {
  const sc = MATH_SCOPE["tropical-padic-tree"];
  assert.ok(sc.exactNote.includes("Integer p-adic valuations and finite ultrametric checks."));
  assert.ok(sc.exactNote.includes("evaluated numerically in Float64"));
  assert.ok(sc.numericNote.includes("inspired by the (p+1)-regular Bruhat-Tits tree"));
  assert.ok(sc.numericNote.includes("abstract truncated tree"));
  assert.ok(sc.numericNote.includes("schematic"));
});

check("Entry 16: consistent FIPS 206 in-development qualification with NIST IR 8413 context", () => {
  const e16 = fractals.find((f) => f.slug === "falcon-fndsa-lattice");
  assert.ok(e16.subtitle.includes("FIPS 206 in development"));
  assert.ok(e16.summary.includes("FIPS 206 in development"));
  assert.ok(e16.summary.includes("NIST IR 8413"));
  assert.ok(MATH_SCOPE["falcon-fndsa-lattice"].title.includes("FIPS 206 in development"));
  const html = fs.readFileSync(path.join(ROOT, "site/falcon-fndsa-lattice.html"), "utf8");
  assert.ok(html.includes("FIPS 206 in dev"));
  assert.ok(html.includes("NIST IR 8413"));
});

check("CLI list output maintains >= 2-space column separation on every row including Entry 18", () => {
  const res = spawnSync(process.execPath, [path.join(ROOT, "cli/fractals-cli.mjs"), "list"], { encoding: "utf8" });
  assert.equal(res.status, 0);
  const lines = res.stdout.trim().split(/\r?\n/);
  assert.equal(lines.length, 19); // header + 18 entries
  const row18 = lines.find((l) => l.startsWith("18"));
  assert.ok(row18, "Entry 18 row missing");
  assert.ok(row18.includes("18-tropical-padic-ultrametric  tropical-padic-tree"), "Entry 18 invariant collided with slug: " + row18);
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].trim().split(/\s{2,}/);
    assert.equal(cols.length, 5, "Expected 5 cleanly separated columns on line: " + lines[i]);
  }
});

check("Entries 15-18 viewers contain zero innerHTML usage", () => {
  for (const rel of [
    "site/fractals/slh-dsa-hypertree/hypertree.js",
    "site/fractals/falcon-fndsa-lattice/falcon.js",
    "site/fractals/fhe-noise-budget-cliff/fhe.js",
    "site/fractals/tropical-padic-tree/tropical.js",
  ]) {
    const txt = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!/\.innerHTML\b/.test(txt), rel + " still uses innerHTML");
  }
});


check("Entry 17 CLI replays nondefault baseNoise and depth 1-to-1 with browser math", () => {
  const res1 = spawnSync(
    process.execPath,
    [path.join(ROOT, "cli/fractals-cli.mjs"), "run", "17", "--param", "depth=10.8", "--param", "baseNoise=4.8", "--param", "bootstrap=0"],
    { encoding: "utf8" }
  );
  assert.equal(res1.status, 0, res1.stderr);
  const row1 = JSON.parse(res1.stdout);
  const expected1 = fheMetrics(10.8, 4.8, 0);
  assert.equal(row1.baseNoise, 4.8);
  assert.ok(Math.abs(row1.ratio - expected1.ratio) < 1e-12);
  assert.equal(row1.status, "BUDGET_EXCEEDED");

  const res2 = spawnSync(
    process.execPath,
    [path.join(ROOT, "cli/fractals-cli.mjs"), "run", "17", "--param", "depth=8", "--param", "baseNoise=1", "--param", "bootstrap=0"],
    { encoding: "utf8" }
  );
  assert.equal(res2.status, 0, res2.stderr);
  const row2 = JSON.parse(res2.stdout);
  const expected2 = fheMetrics(8, 1, 0);
  assert.equal(row2.status, expected2.status);
  assert.equal(row2.status, "CLEAN");
});

check("Entry 18 recipe mapping and CLI replay support primeIdx, depth=5, explicit prime override, and reject invalid prime", () => {
  const mapped = recipeToCliParams({
    entry: "18",
    slug: "tropical-padic-tree",
    params: { primeIdx: 2, bend: -0.25, depth: 5 },
  });
  assert.equal(mapped.prime, 5);
  assert.equal(mapped.depth, 5);

  const non18 = recipeToCliParams({
    entry: "09",
    slug: "supersingular-isogeny-expander",
    params: { primeIdx: 2 },
  });
  assert.equal(non18.prime, undefined);

  const res5 = spawnSync(
    process.execPath,
    [path.join(ROOT, "cli/fractals-cli.mjs"), "run", "18", "--param", "prime=5", "--param", "bend=-0.25", "--param", "depth=5"],
    { encoding: "utf8" }
  );
  assert.equal(res5.status, 0, res5.stderr);
  const row5 = JSON.parse(res5.stdout);
  const exp5 = tropicalPadicMetrics(5, -0.25, 5);
  assert.equal(row5.prime, 5);
  assert.equal(row5.depth, 5);
  assert.equal(row5.treeNodes, exp5.treeNodes);

  const bad = spawnSync(
    process.execPath,
    [path.join(ROOT, "cli/fractals-cli.mjs"), "run", "18", "--param", "prime=4"],
    { encoding: "utf8" }
  );
  assert.notEqual(bad.status, 0, "Entry 18 CLI must reject unsupported prime=4");
});

check("Entry 18 GLSL tropical coefficients match CPU TROPICAL_COEFFS and preserve exact ties", () => {
  const glsl = fs.readFileSync(path.join(ROOT, "site/fractals/tropical-padic-tree/tropical.js"), "utf8");
  assert.ok(glsl.includes("float t0 = x + z + bend * 0.25;"), "t0 bend coeff mismatch");
  assert.ok(glsl.includes("float t3 = -0.8 * x - 0.7 * z + 0.45 - bend * 0.20;"), "t3 bend coeff mismatch");
  assert.ok(glsl.includes("float t4 = 0.15 + bend * 0.35;"), "t4 bend coeff mismatch");
  assert.equal(TROPICAL_COEFFS.b0, 0.25);
  assert.equal(TROPICAL_COEFFS.b3, -0.2);
  assert.equal(TROPICAL_COEFFS.b4, 0.35);
  assert.ok(!glsl.includes("t0 < m1 - 1e-4"), "old tie-discarding ridge logic still present");
  assert.ok(!glsl.includes("step(0.96, blend)"), "old dead-zone blend step still present");
  const tie = tropicalPoly(0.5, -0.05, 0);
  assert.equal(tie.ridgeGap, 0);
});

check("Entry 16 formatted fixed readouts vary across slider combinations", () => {
  const pairs = new Set();
  for (let k = 0; k <= 220; k += 10) {
    for (let g = 35; g <= 240; g += 15) {
      const m = falconMetrics(k / 100, g / 100);
      pairs.add((m.orthogonalityDefect - 1).toFixed(3) + " " + m.anisotropy.toFixed(3));
    }
  }
  assert.ok(pairs.size > 100, "Expected >100 distinct Entry 16 readout pairs, got " + pairs.size);
});

check("Entry 17 panel, math-scope, and tour text qualify budget vs round-trip semantics", () => {
  const panelTxt = fs.readFileSync(path.join(ROOT, "site/fractals/fhe-noise-budget-cliff/panel.js"), "utf8");
  assert.ok(panelTxt.includes("Budget compares modeled noise with Q/(2t)."));
  assert.ok(panelTxt.includes("CLEAN requires both"));
  const scopeTxt = MATH_SCOPE["fhe-noise-budget-cliff"].derivation.join(" ");
  assert.ok(scopeTxt.includes("Budget compares modeled noise with the decoding limit Q/(2t) = 2048."));
  const tourSteps = TOURS["fhe-noise-budget-cliff"].steps;
  assert.ok(tourSteps[1].check.reveal.includes("CLEAN requires both"));
});

check("Entries 15-18 viewers use captureCurr/blendAndPresent and hashState.listen, never accum.draw", () => {
  for (const rel of [
    "site/fractals/slh-dsa-hypertree/hypertree.js",
    "site/fractals/falcon-fndsa-lattice/falcon.js",
    "site/fractals/fhe-noise-budget-cliff/fhe.js",
    "site/fractals/tropical-padic-tree/tropical.js",
  ]) {
    const txt = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!txt.includes("accum.draw("), rel + " still calls accum.draw");
    assert.ok(txt.includes("accum.captureCurr()"), rel + " missing accum.captureCurr()");
    assert.ok(txt.includes("accum.blendAndPresent()"), rel + " missing accum.blendAndPresent()");
    assert.ok(txt.includes("hashState.listen("), rel + " missing hashState.listen()");
  }
  const hsTxt = fs.readFileSync(path.join(ROOT, "site/fractals/hash-state.js"), "utf8");
  assert.ok(hsTxt.includes("writesPaused = prevPaused;"), "hash-state.js must restore writesPaused in finally");
});


check("CLI and recipe validator reject invalid types, out-of-range values, and alias conflicts", () => {
  for (const [entry, param] of [
    ["17", "depth=abc"],
    ["17", "baseNoise=oops"],
    ["18", "bend=bad"],
    ["18", "bend=3"],
    ["18", "prime=4"],
  ]) {
    const r = spawnSync(
      process.execPath,
      [path.join(ROOT, "cli/fractals-cli.mjs"), "run", entry, "--param", param],
      { encoding: "utf8" }
    );
    assert.notEqual(r.status, 0, "Expected CLI run to reject " + entry + " " + param);
  }
  const badRec = spawnSync(
    process.execPath,
    [path.join(ROOT, "cli/fractals-cli.mjs"), "recipe", "17", "--param", "depth=abc"],
    { encoding: "utf8" }
  );
  assert.notEqual(badRec.status, 0, "Expected CLI recipe to reject depth=abc");

  const p5 = parseRecipeJson(
    {
      schema: "fractals.desync.us/recipe/v1",
      recipeSchemaVersion: 1,
      entry: "18",
      slug: "tropical-padic-tree",
      params: { prime: 5, depth: 5 },
      state: { prime: 5, depth: 5 },
    },
    {
      expectedSlug: "tropical-padic-tree",
      fieldSpecs: {
        primeIdx: { type: "int", integer: true, min: 0, max: 2 },
        depth: { type: "int", integer: true, min: 2, max: 6 },
      },
    }
  );
  assert.equal(p5.ok, true, p5.error);
  assert.equal(p5.recipe.params.primeIdx, 2);
  assert.equal(p5.recipe.params.depth, 5);

  const conflict = parseRecipeJson(
    {
      schema: "fractals.desync.us/recipe/v1",
      recipeSchemaVersion: 1,
      entry: "18",
      slug: "tropical-padic-tree",
      params: { prime: 5, primeIdx: 0 },
      state: { prime: 5, primeIdx: 0 },
    },
    { expectedSlug: "tropical-padic-tree" }
  );
  assert.equal(conflict.ok, false, "Conflicting prime and primeIdx must fail validation");

  const strDepth = parseRecipeJson(
    {
      schema: "fractals.desync.us/recipe/v1",
      recipeSchemaVersion: 1,
      entry: "17",
      slug: "fhe-noise-budget-cliff",
      params: { depth: "8" },
      state: { depth: "8" },
    },
    {
      expectedSlug: "fhe-noise-budget-cliff",
      fieldSpecs: {
        depth: { type: "float", integer: false, min: 0, max: 12 },
      },
    }
  );
  assert.equal(strDepth.ok, false, "String numeric field must be rejected");

  const halfBase = spawnSync(
    process.execPath,
    [path.join(ROOT, "cli/fractals-cli.mjs"), "run", "17", "--param", "baseNoise=0.5", "--param", "depth=8"],
    { encoding: "utf8" }
  );
  assert.equal(halfBase.status, 0, halfBase.stderr);
});

check("All viewer CSS files have balanced braces and complete rules, and IR 8214C / fheNoiseAtDepth semantics are exact", () => {
  const cssFiles = [
    "site/fractals/viewer-shared.css",
    "site/fractals/slh-dsa-hypertree/viewer.css",
    "site/fractals/falcon-fndsa-lattice/viewer.css",
    "site/fractals/fhe-noise-budget-cliff/viewer.css",
    "site/fractals/tropical-padic-tree/viewer.css",
  ];
  for (const rel of cssFiles) {
    const txt = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const open = (txt.match(/\{/g) || []).length;
    const close = (txt.match(/\}/g) || []).length;
    assert.equal(open, close, rel + " has unbalanced CSS braces: " + open + " vs " + close);
    assert.ok(open > 10, rel + " unexpectedly short");
  }
  const st = fheNoiseAtDepth(4, 3.2, 2.15, 4096);
  assert.equal(typeof st.withinBudget, "boolean");
  assert.equal("decodable" in st, false, "fheNoiseAtDepth should expose withinBudget, not composite decodable");
  const cite = MATH_SCOPE["fhe-noise-budget-cliff"].citations[0];
  assert.ok(cite.includes("Category S5: FHE)"), "IR 8214C citation should list S5: FHE separately");
});


// Independent Gram-Schmidt reference for Entry 16, computed from the NTRU
// equation 111*G - 110*F = q by hand: k = round(221q/24421), F0 = q - 111k, G0 = q - 110k,
// b1 = (111, 110), b2 = (F0 + 111s, G0 + 110s). The orthogonalized second vector is
// b2 - mu*b1 with mu = <b1, b2> / <b1, b1>; its length is |det| / |b1| = q / sqrt(24421).
check("Entry 16 Gram-Schmidt orthogonal component matches an independent reference", () => {
  const q = 12289;
  const k = Math.round((221 * q) / 24421);
  const F0 = q - 111 * k;
  const G0 = q - 110 * k;
  assert.equal(111 * G0 - 110 * F0, q);
  assert.deepEqual([F0, G0], [-32, 79]);
  for (const s of [0, 0.12, 0.5, 1.3, 2.2]) {
    const b1 = [111, 110];
    const b2 = [F0 + 111 * s, G0 + 110 * s];
    const mu = (b1[0] * b2[0] + b1[1] * b2[1]) / 24421;
    const orth = [b2[0] - mu * b1[0], b2[1] - mu * b1[1]];
    const want = Math.hypot(orth[0], orth[1]);
    assert.ok(Math.abs(want - q / Math.sqrt(24421)) < 1e-9, "reference length q/sqrt(13)");
    const gs = gramSchmidtStats(b1, b2);
    assert.ok(Math.abs(gs.mu - mu) < 1e-12, "mu at skew " + s + ": " + gs.mu + " vs " + mu);
    assert.ok(Math.abs(gs.n2Orth - want) < 1e-9, "n2Orth at skew " + s + ": " + gs.n2Orth + " vs " + want);
    const m = falconMetrics(s, 1.15);
    assert.ok(Math.abs(m.gsNormMax - Math.max(Math.sqrt(24421), want)) < 1e-9, "gsNormMax at skew " + s + ": " + m.gsNormMax + " vs " + want);
  }
});

// Independent tropical max-plus reference for Entry 18: the five affine terms
// are written out here, and the value, ridge gap and active face are taken
// from a sorted copy.
check("Entry 18 tropical polynomial matches an independent term reference", () => {
  const ref = (x, y, b) => {
    const terms = [
      x + y + 0.25 * b,
      -x + 0.5 * y - 0.3,
      0.4 * x - y + 0.2,
      -0.8 * x - 0.7 * y + 0.45 - 0.2 * b,
      0.15 + 0.35 * b,
    ];
    const order = terms.map((v, i) => [v, i]).sort((p, r) => r[0] - p[0]);
    return { value: order[0][0], ridgeGap: order[0][0] - order[1][0], activeFace: order[0][1] };
  };
  let n = 0;
  for (const b of [-1, -0.5, 0, 0.35, 1]) {
    for (let i = 0; i <= 12; i++) {
      for (let j = 0; j <= 12; j++) {
        const x = -1.5 + 0.25 * i, y = -1.5 + 0.25 * j;
        const got = tropicalPoly(x, y, b);
        const want = ref(x, y, b);
        assert.ok(Math.abs(got.value - want.value) < 1e-12, "value at " + [x, y, b] + ": " + got.value + " vs " + want.value);
        assert.ok(Math.abs(got.ridgeGap - want.ridgeGap) < 1e-12, "ridgeGap at " + [x, y, b] + ": " + got.ridgeGap + " vs " + want.ridgeGap);
        if (want.ridgeGap > 1e-9) assert.equal(got.activeFace, want.activeFace, "activeFace at " + [x, y, b]);
        n++;
      }
    }
  }
  assert.equal(n, 845);
});

console.log("PASS test_v30_entries (" + passed + " checks)");
