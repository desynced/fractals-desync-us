/* Regression checks for v3.0.0 Entries 15-18 mathematical integrity,
 * LaTeX exports, disclosures, CLI formatting, and safe DOM construction.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { fheMetrics } from "../site/fractals/fhe-noise-budget-cliff/math.js";
import { falconMetrics } from "../site/fractals/falcon-fndsa-lattice/math.js";
import { MATH_SCOPE } from "../site/fractals/math-scope.js";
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
  // Explicitly verify depth=8 (the previously contradictory boundary case)
  const d8 = fheMetrics(8, 3.2, 0);
  assert.equal(d8.withinBudget, true);
  assert.equal(d8.roundTripOk, false);
  assert.equal(d8.decodable, false);
  assert.equal(d8.status, "ROUND-TRIP FAIL");
});

check("Entry 17: exceeded budget reports BUDGET_EXCEEDED even when toy round trip succeeds", () => {
  const m = fheMetrics(11, 7.3, 0);
  assert.equal(m.withinBudget, false);
  assert.equal(m.roundTripOk, true);
  assert.equal(m.decodable, false);
  assert.equal(m.status, "BUDGET_EXCEEDED");
  const derivation = MATH_SCOPE["fhe-noise-budget-cliff"].derivation.join(" ");
  assert.ok(derivation.includes("does not always mean that the separate toy modular round-trip failed"));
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
  assert.ok(MATH_SCOPE["fhe-noise-budget-cliff"].latex.includes("\\qquad") && MATH_SCOPE["fhe-noise-budget-cliff"].latex.includes("\\max") && MATH_SCOPE["fhe-noise-budget-cliff"].latex.includes("\\frac{q/2}"));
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

console.log("PASS test_v30_entries (" + passed + " checks)");
